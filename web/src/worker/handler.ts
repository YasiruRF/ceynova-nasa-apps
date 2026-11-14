/**
 * The worker's logic, kept free of `self` and `postMessage` so it can be unit-tested in Node.
 * intervals.worker.ts wires it to the real worker scope.
 */

import type { BodyName, IntervalsResult, VisibilityContext } from '../core/types';
import { sampleAt } from '../core/ephemeris';
import { intervals, validateVisibilityInputs, VisibilityInputError } from '../core/visibility';
import { YearLoadError, type YearLoader } from '../data/ephemerisYears';
import type { WorkerRequest, WorkerResponse } from './protocol';

export type IntervalsFn = typeof intervals;

export interface HandlerDeps {
  loader: YearLoader;
  /** Dependency injection for tests; production uses the real T2.3 implementation. */
  intervals?: IntervalsFn;
}

const BODIES: readonly BodyName[] = ['sun', 'earth'];

export function createHandler(deps: HandlerDeps) {
  return async function handle(req: WorkerRequest): Promise<WorkerResponse> {
    const fail = (code: Extract<WorkerResponse, { ok: false }>['code'], message: string, year?: number): WorkerResponse => ({
      type: req.type, id: req.id, ok: false, code, message, ...(year === undefined ? {} : { year }),
    });
    let computing = false;
    try {
      if (req.type === 'loadYears') {
        const years = await deps.loader.ensureWindow(req.startMs, req.endMs);
        return { type: 'loadYears', id: req.id, ok: true, years };
      }
      if (req.type === 'intervals') {
        const { scenario, horizon, marginDeg, bodies, site, observerHeightM } = req;
        if (!scenario || !horizon || !site || !Array.isArray(bodies) || !bodies.length || bodies.some((b) => !BODIES.includes(b))) {
          return fail('bad_request', 'Scenario needs a positive duration and bodies from sun, earth.');
        }
        validateVisibilityInputs(bodies[0], scenario, horizon, marginDeg, { site, observerHeightM });
        const coverageRanges = await deps.loader.availableWindow(scenario.startMs, scenario.startMs + scenario.durationMs);
        // Functions are constructed here, never transported in messages. Only known missing times return null.
        const context: VisibilityContext = { site, observerHeightM, coverageRanges, sampleAt: (t) =>
          coverageRanges.some((r) => t >= r.startMs && t < r.endMs) ? sampleAt(t) : null };
        const out: Partial<Record<BodyName, IntervalsResult>> = {};
        computing = true;
        for (const body of bodies) out[body] = (deps.intervals ?? intervals)(body, scenario, horizon, marginDeg, context);
        return { type: 'intervals', id: req.id, ok: true, results: out };
      }
      const unknown = req as { type?: unknown; id: number };
      return { type: 'loadYears', id: unknown.id, ok: false, code: 'bad_request', message: `Unknown request type ${String(unknown.type)}` };
    } catch (err) {
      if (err instanceof YearLoadError) return fail(err.code, err.message, err.year);
      if (err instanceof VisibilityInputError || (!computing && err instanceof RangeError)) return fail('bad_request', err.message);
      return fail('internal', (err as Error).message ?? String(err));
    }
  };
}
