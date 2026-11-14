import { describe, it, expect, beforeEach } from 'vitest';
import { clearEphemerisCache, hasEphemerisForYear, parseEphemeris } from '../core/ephemeris';
import type { HorizonProfile, Interval, Scenario } from '../core/types';
import { createGeometricHorizon } from '../core/observer';
import { createYearLoader, type FetchYear } from '../data/ephemerisYears';
import { createHandler, type IntervalsFn } from './handler';
import { createIntervalsClient, WorkerRequestError, type WorkerLike } from './client';
import type { WorkerRequest, WorkerResponse } from './protocol';

// A tiny valid ephemeris file per year, built in memory, so these tests do not depend on data files.
function fakeYearFile(year: number): ArrayBuffer {
  const count = 8;
  const header = JSON.stringify({
    format: 1, year, frame: 'MOON_ME', step_s: 1800, start_utc: new Date(Date.UTC(year - 1, 11, 31, 23)).toISOString(),
    count, fields: [], aberration: 'LT+S', kernels: [], generated_utc: '',
  });
  const padded = header.padEnd(Math.ceil((4 + header.length) / 4) * 4 - 4, ' ');
  const bytes = new Uint8Array(4 + padded.length + count * 7 * 4);
  new DataView(bytes.buffer).setUint32(0, padded.length, true);
  bytes.set(new TextEncoder().encode(padded), 4);
  const f = new Float32Array(bytes.buffer, 4 + padded.length, count * 7);
  for (let i = 0; i < count; i++) f.set([1, 0, 0, 1.5e8, 0, 384000, 0], i * 7);
  parseEphemeris(bytes.buffer); // sanity: our fake must be valid
  return bytes.buffer;
}

const available = new Set([2026, 2027]);
const fetchYear: FetchYear = async (y) => (available.has(y) ? fakeYearFile(y) : null);

const scenario: Scenario = { siteId: 'x', startMs: Date.UTC(2026, 11, 28), durationMs: 7 * 86_400_000, landerClass: 'medium' };
// Explicit synthetic geometric assumption: zero ground, observer 2 m above that baseline.
const horizon: HorizonProfile = createGeometricHorizon({ id: 'x', latDeg: 0, lonDegEast: 0 }, 'medium', 2);

describe('intervals worker handler (T2.5)', () => {
  beforeEach(() => clearEphemerisCache());

  it('loads the years of a window on request', async () => {
    const handle = createHandler({ loader: createYearLoader(fetchYear), intervals: null });
    const res = await handle({ type: 'loadYears', id: 1, startMs: scenario.startMs, endMs: scenario.startMs + scenario.durationMs });
    expect(res).toEqual({ type: 'loadYears', id: 1, ok: true, years: [2026, 2027] });
    expect(hasEphemerisForYear(2027)).toBe(true);
  });

  it('loads the needed years before computing, then answers not_available while T2.3 is missing', async () => {
    const handle = createHandler({ loader: createYearLoader(fetchYear), intervals: null });
    const res = await handle({ type: 'intervals', id: 2, scenario, horizon, marginDeg: 0.25, bodies: ['sun'] });
    expect(res).toMatchObject({ id: 2, ok: false, code: 'not_available' });
    expect(hasEphemerisForYear(2026) && hasEphemerisForYear(2027)).toBe(true);
  });

  it('calls the interval function once per body with the request values', async () => {
    const calls: unknown[][] = [];
    const fake: IntervalsFn = (body, sc, hz, m) => {
      calls.push([body, sc.siteId, hz.n, m]);
      return [{ startMs: sc.startMs, endMs: sc.startMs + 1, state: 'clear', startsBeforeWindow: true, endsAfterWindow: false } as Interval];
    };
    const handle = createHandler({ loader: createYearLoader(fetchYear), intervals: fake });
    const res = await handle({ type: 'intervals', id: 3, scenario, horizon, marginDeg: 0.25, bodies: ['sun', 'earth'] });
    expect(res.ok).toBe(true);
    expect(calls).toEqual([['sun', 'x', 720, 0.25], ['earth', 'x', 720, 0.25]]);
  });

  it('passes a missing year through with its code and year', async () => {
    const handle = createHandler({ loader: createYearLoader(fetchYear), intervals: null });
    const res = await handle({ type: 'loadYears', id: 4, startMs: Date.UTC(2040, 0, 2), endMs: Date.UTC(2040, 0, 9) });
    expect(res).toMatchObject({ id: 4, ok: false, code: 'missing', year: 2040 });
  });

  it('rejects bad requests', async () => {
    const handle = createHandler({ loader: createYearLoader(fetchYear), intervals: null });
    expect(await handle({ type: 'intervals', id: 5, scenario: { ...scenario, durationMs: 0 }, horizon, marginDeg: 0.25, bodies: ['sun'] }))
      .toMatchObject({ ok: false, code: 'bad_request' });
    expect(await handle({ type: 'loadYears', id: 6, startMs: 10, endMs: 5 })).toMatchObject({ ok: false, code: 'bad_request' });
  });
});

describe('intervals worker client (T2.5)', () => {
  /** Connects the client to the handler as if through postMessage, answering out of order. */
  function fakeWorker(): WorkerLike {
    const handle = createHandler({ loader: createYearLoader(fetchYear), intervals: null });
    const w: WorkerLike = {
      onmessage: null,
      postMessage(msg: WorkerRequest) {
        const delay = msg.id % 2 === 1 ? 5 : 0;
        setTimeout(async () => {
          const res: WorkerResponse = await handle(msg);
          w.onmessage?.({ data: res } as MessageEvent<WorkerResponse>);
        }, delay);
      },
      terminate() {},
    };
    return w;
  }

  beforeEach(() => clearEphemerisCache());

  it('matches answers to requests by id, even out of order', async () => {
    const client = createIntervalsClient(fakeWorker());
    const [a, b] = await Promise.all([
      client.loadYears(Date.UTC(2026, 5, 1), Date.UTC(2026, 5, 2)),
      client.loadYears(Date.UTC(2026, 11, 30), Date.UTC(2027, 0, 2)),
    ]);
    expect(a.years).toEqual([2026]);
    expect(b.years).toEqual([2026, 2027]);
  });

  it('rejects with the worker error code', async () => {
    const client = createIntervalsClient(fakeWorker());
    const err = await client.intervals(scenario, horizon, 0.25).catch((e) => e);
    expect(err).toBeInstanceOf(WorkerRequestError);
    expect((err as WorkerRequestError).response.code).toBe('not_available');
  });

  it('terminate rejects requests still waiting', async () => {
    const client = createIntervalsClient(fakeWorker());
    const p = client.loadYears(Date.UTC(2026, 5, 1), Date.UTC(2026, 5, 2));
    client.terminate();
    await expect(p).rejects.toThrow('Worker terminated');
  });
});
