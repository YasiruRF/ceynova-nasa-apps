/**
 * The worker's logic, kept free of `self` and `postMessage` so it can be unit-tested in Node.
 * intervals.worker.ts wires it to the real worker scope.
 */

import type { BodyName, HorizonProfile, Interval, Scenario } from '../core/types';
import { YearLoadError, type YearLoader } from '../data/ephemerisYears';
import type { WorkerRequest, WorkerResponse } from './protocol';

/** Same shape as `intervals(body, scenario, horizon, margin)` in CONTRACTS section 6 (core/visibility.ts, T2.3). */
export type IntervalsFn = (body: BodyName, scenario: Scenario, horizon: HorizonProfile, marginDeg: number) => Interval[];

export interface HandlerDeps {
  loader: YearLoader;
  /** null until core/visibility.ts (T2.3) exists; requests then answer `not_available`. */
  intervals: IntervalsFn | null;
}

const BODIES: readonly BodyName[] = ['sun', 'earth'];

export function createHandler(deps: HandlerDeps) {
  return async function handle(req: WorkerRequest): Promise<WorkerResponse> {
    const fail = (code: Extract<WorkerResponse, { ok: false }>['code'], message: string, year?: number): WorkerResponse => ({
      type: req.type, id: req.id, ok: false, code, message, ...(year === undefined ? {} : { year }),
    });
    try {
      if (req.type === 'loadYears') {
        const years = await deps.loader.ensureWindow(req.startMs, req.endMs);
        return { type: 'loadYears', id: req.id, ok: true, years };
      }
      if (req.type === 'intervals') {
        const { scenario, horizon, marginDeg, bodies } = req;
        if (!(scenario.durationMs > 0) || !bodies.length || bodies.some((b) => !BODIES.includes(b))) {
          return fail('bad_request', 'Scenario needs a positive duration and bodies from sun, earth.');
        }
        await deps.loader.ensureWindow(scenario.startMs, scenario.startMs + scenario.durationMs);
        if (!deps.intervals) {
          return fail('not_available', 'Interval computation (core/visibility.ts, T2.3) is not connected yet.');
        }
        const out: Partial<Record<BodyName, Interval[]>> = {};
        for (const body of bodies) out[body] = deps.intervals(body, scenario, horizon, marginDeg);
        return { type: 'intervals', id: req.id, ok: true, intervals: out };
      }
      const unknown = req as { type?: unknown; id: number };
      return { type: 'loadYears', id: unknown.id, ok: false, code: 'bad_request', message: `Unknown request type ${String(unknown.type)}` };
    } catch (err) {
      if (err instanceof YearLoadError) return fail(err.code, err.message, err.year);
      if (err instanceof RangeError) return fail('bad_request', err.message);
      return fail('internal', (err as Error).message ?? String(err));
    }
  };
}
