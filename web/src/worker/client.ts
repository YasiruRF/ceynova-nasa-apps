/**
 * Main-thread wrapper around the intervals worker: one promise per request, matched by id.
 */

import type { BodyName, HorizonProfile, Scenario, VisibilityContext } from '../core/types';
import type { WorkerRequest, WorkerResponse } from './protocol';

/** The part of a Worker this client uses, so tests can pass a fake. */
export interface WorkerLike {
  postMessage(msg: WorkerRequest): void;
  onmessage: ((ev: MessageEvent<WorkerResponse>) => void) | null;
  terminate(): void;
}

type Ok<T extends WorkerResponse['type']> = Extract<WorkerResponse, { type: T; ok: true }>;
type Err = Extract<WorkerResponse, { ok: false }>;

export class WorkerRequestError extends Error {
  constructor(public readonly response: Err) {
    super(response.message);
    this.name = 'WorkerRequestError';
  }
}

export interface IntervalsClient {
  loadYears(startMs: number, endMs: number): Promise<Ok<'loadYears'>>;
  intervals(scenario: Scenario, horizon: HorizonProfile, marginDeg: number,
    observer: Pick<VisibilityContext, 'site' | 'observerHeightM'>, bodies?: BodyName[]): Promise<Ok<'intervals'>>;
  terminate(): void;
}

export function createIntervalsClient(worker: WorkerLike): IntervalsClient {
  let nextId = 1;
  const pending = new Map<number, { resolve: (r: WorkerResponse) => void; reject: (e: Error) => void }>();
  worker.onmessage = (ev) => {
    const res = ev.data;
    const p = pending.get(res.id);
    if (!p) return;
    pending.delete(res.id);
    if (res.ok) p.resolve(res);
    else p.reject(new WorkerRequestError(res));
  };

  function send<T extends WorkerResponse['type']>(req: WorkerRequest): Promise<Ok<T>> {
    return new Promise((resolve, reject) => {
      pending.set(req.id, { resolve: resolve as (r: WorkerResponse) => void, reject });
      worker.postMessage(req);
    });
  }

  return {
    loadYears: (startMs, endMs) => send<'loadYears'>({ type: 'loadYears', id: nextId++, startMs, endMs }),
    intervals: (scenario, horizon, marginDeg, observer, bodies = ['sun', 'earth']) =>
      send<'intervals'>({ type: 'intervals', id: nextId++, scenario, horizon, marginDeg, bodies, ...observer }),
    terminate() {
      worker.terminate();
      for (const p of pending.values()) p.reject(new Error('Worker terminated'));
      pending.clear();
    },
  };
}

/** Starts the real worker (browser only). */
export function startIntervalsWorker(): IntervalsClient {
  const w = new Worker(new URL('./intervals.worker.ts', import.meta.url), { type: 'module' });
  return createIntervalsClient(w as unknown as WorkerLike);
}
