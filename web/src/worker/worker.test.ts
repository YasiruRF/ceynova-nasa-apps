import { describe, it, expect, beforeEach, vi } from 'vitest';
import { clearEphemerisCache, hasEphemerisForYear, parseEphemeris } from '../core/ephemeris';
import type { HorizonProfile, Scenario } from '../core/types';
import { createGeometricHorizon } from '../core/observer';
import { createYearLoader, type FetchYear } from '../data/ephemerisYears';
import { createHandler, type IntervalsFn } from './handler';
import { createIntervalsClient, WorkerRequestError, type WorkerLike } from './client';
import type { WorkerRequest, WorkerResponse } from './protocol';
import type { IntervalsRequest } from './protocol';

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
const observer = { site: { id: 'x', latDeg: 0, lonDegEast: 0 }, observerHeightM: 2 };
function request(id: number, changes: Partial<IntervalsRequest> = {}): IntervalsRequest {
  return { type: 'intervals', id, scenario, horizon, marginDeg: 0.25, bodies: ['sun'], ...observer, ...changes };
}

describe('intervals worker handler (T2.5)', () => {
  beforeEach(() => clearEphemerisCache());

  it('loads the years of a window on request', async () => {
    const handle = createHandler({ loader: createYearLoader(fetchYear) });
    const res = await handle({ type: 'loadYears', id: 1, startMs: scenario.startMs, endMs: scenario.startMs + scenario.durationMs });
    expect(res).toEqual({ type: 'loadYears', id: 1, ok: true, years: [2026, 2027] });
    expect(hasEphemerisForYear(2027)).toBe(true);
  });

  it('constructs the real sampler and returns both intervals and gaps for partial coverage', async () => {
    const handle = createHandler({ loader: createYearLoader(fetchYear) });
    const res = await handle(request(2));
    expect(res).toMatchObject({ id: 2, ok: true, type: 'intervals' });
    if (!res.ok || res.type !== 'intervals') throw Error('expected intervals response');
    expect(res.results.sun!.intervals.length).toBeGreaterThan(0);
    expect(res.results.sun!.gaps.length).toBeGreaterThan(0);
    const pieces = [...res.results.sun!.intervals, ...res.results.sun!.gaps].sort((a, b) => a.startMs - b.startMs);
    expect(pieces[0].startMs).toBe(scenario.startMs);
    expect(pieces.at(-1)!.endMs).toBe(scenario.startMs + scenario.durationMs);
    pieces.slice(1).forEach((p, i) => expect(p.startMs).toBe(pieces[i].endMs));
    expect(hasEphemerisForYear(2026) && hasEphemerisForYear(2027)).toBe(true);
  });

  it('calls the interval function once per body with the request values', async () => {
    const calls: unknown[][] = [];
    const fake: IntervalsFn = (body, sc, hz, m, context) => {
      calls.push([body, sc.siteId, hz.n, m]);
      expect(context.site).toEqual(observer.site);
      expect(context.observerHeightM).toBe(2);
      expect(context.sampleAt(Date.UTC(2027, 0, 1))).not.toBeNull();
      expect(context.sampleAt(sc.startMs)).toBeNull();
      return { intervals: [], gaps: [{ startMs: sc.startMs, endMs: sc.startMs + sc.durationMs, reason: 'ephemeris_gap' }] };
    };
    const handle = createHandler({ loader: createYearLoader(fetchYear), intervals: fake });
    const res = await handle(request(3, { bodies: ['sun', 'earth'] }));
    expect(res.ok).toBe(true);
    expect(calls).toEqual([['sun', 'x', 720, 0.25], ['earth', 'x', 720, 0.25]]);
  });

  it('passes a missing year through with its code and year', async () => {
    const handle = createHandler({ loader: createYearLoader(fetchYear) });
    const res = await handle({ type: 'loadYears', id: 4, startMs: Date.UTC(2040, 0, 2), endMs: Date.UTC(2040, 0, 9) });
    expect(res).toMatchObject({ id: 4, ok: false, code: 'missing', year: 2040 });
  });

  it('rejects bad requests', async () => {
    const handle = createHandler({ loader: createYearLoader(fetchYear) });
    expect(await handle(request(5, { scenario: { ...scenario, durationMs: 0 } })))
      .toMatchObject({ ok: false, code: 'bad_request' });
    expect(await handle({ type: 'loadYears', id: 6, startMs: 10, endMs: 5 })).toMatchObject({ ok: false, code: 'bad_request' });
    expect(await handle(request(7, { observerHeightM: 5 }))).toMatchObject({ code: 'bad_request' });
    expect(await handle(request(8, { site: { ...observer.site, latDeg: 5 } }))).toMatchObject({ code: 'bad_request' });
    expect(await handle(request(9, { marginDeg: NaN }))).toMatchObject({ code: 'bad_request' });
    expect(await handle(request(15, { horizon: { ...horizon, elevationDeg: undefined! } }))).toMatchObject({ code: 'bad_request' });
  });

  it('does not lose available padding when the next calendar year is missing', async () => {
    const loader = createYearLoader(async (y) => y === 2027 ? fakeYearFile(y) : null);
    const handle = createHandler({ loader });
    const partial = { ...scenario, startMs: Date.UTC(2026, 11, 31, 23), durationMs: 2 * 3600000 };
    const res = await handle(request(10, { scenario: partial }));
    if (!res.ok || res.type !== 'intervals') throw Error('expected partial success');
    expect(res.results.sun!.gaps).toEqual([{ startMs: partial.startMs, endMs: partial.startMs + 1800000, reason: 'ephemeris_gap' }]);
    expect(res.results.sun!.intervals[0].startMs).toBe(partial.startMs + 1800000);
  });

  it('returns entirely missing coverage as a gap instead of a worker failure', async () => {
    const handle = createHandler({ loader: createYearLoader(async () => null) });
    const res = await handle(request(11));
    expect(res).toMatchObject({ ok: true, results: { sun: { intervals: [], gaps: [
      { startMs: scenario.startMs, endMs: scenario.startMs + scenario.durationMs, reason: 'ephemeris_gap' },
    ] } } });
  });

  it('keeps corrupt files, network failures and programming errors separate from data gaps', async () => {
    const network = createHandler({ loader: createYearLoader(async () => { throw Error('offline'); }) });
    expect(await network(request(12))).toMatchObject({ ok: false, code: 'network' });
    const corrupt = createHandler({ loader: createYearLoader(async () => new ArrayBuffer(2)) });
    expect(await corrupt(request(13))).toMatchObject({ ok: false, code: 'bad_file' });
    const broken = createHandler({ loader: createYearLoader(fetchYear), intervals: () => { throw new RangeError('broken implementation'); } });
    expect(await broken(request(14))).toMatchObject({ ok: false, code: 'internal', message: 'broken implementation' });
  });

  it('wires the real worker entry to file loading, context construction and interval responses', async () => {
    vi.resetModules();
    const scope = { postMessage: vi.fn(), onmessage: null as ((ev: MessageEvent<WorkerRequest>) => Promise<void>) | null };
    vi.stubGlobal('self', scope);
    vi.stubGlobal('fetch', vi.fn(async () => ({ status: 200, ok: true, arrayBuffer: async () => fakeYearFile(2026) })));
    try {
      await import('./intervals.worker');
      expect(scope.onmessage).toBeTypeOf('function');
      const sc = { ...scenario, startMs: Date.UTC(2026, 0, 1), durationMs: 3 * 3600000 };
      await scope.onmessage!({ data: request(16, { scenario: sc }) } as MessageEvent<WorkerRequest>);
      const response = scope.postMessage.mock.calls[0][0] as WorkerResponse;
      expect(response).toMatchObject({ type: 'intervals', id: 16, ok: true });
      if (!response.ok || response.type !== 'intervals') throw Error('expected worker result');
      expect(response.results.sun!.intervals.length).toBeGreaterThan(0);
      expect(response.results.sun!.gaps).toHaveLength(1);
    } finally { vi.unstubAllGlobals(); vi.resetModules(); }
  });
});

describe('intervals worker client (T2.5)', () => {
  /** Connects the client to the handler as if through postMessage, answering out of order. */
  function fakeWorker(): WorkerLike {
    const handle = createHandler({ loader: createYearLoader(fetchYear) });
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
    const err = await client.intervals(scenario, horizon, -1, observer).catch((e) => e);
    expect(err).toBeInstanceOf(WorkerRequestError);
    expect((err as WorkerRequestError).response.code).toBe('bad_request');
  });

  it('transports structured observer data and returns intervals and gaps for both bodies', async () => {
    const worker = fakeWorker();
    const original = worker.postMessage.bind(worker);
    worker.postMessage = (msg) => {
      const cloned = structuredClone(msg);
      if (cloned.type === 'intervals') {
        expect(cloned.site).toEqual(observer.site);
        expect(cloned.observerHeightM).toBe(2);
        expect(Object.values(cloned).some((v) => typeof v === 'function')).toBe(false);
      }
      original(cloned);
    };
    const client = createIntervalsClient(worker);
    const res = await client.intervals(scenario, horizon, 0.25, observer);
    expect(res.results.sun).toHaveProperty('intervals'); expect(res.results.sun).toHaveProperty('gaps');
    expect(res.results.earth).toHaveProperty('intervals'); expect(res.results.earth).toHaveProperty('gaps');
  });

  it('terminate rejects requests still waiting', async () => {
    const client = createIntervalsClient(fakeWorker());
    const p = client.loadYears(Date.UTC(2026, 5, 1), Date.UTC(2026, 5, 2));
    client.terminate();
    await expect(p).rejects.toThrow('Worker terminated');
  });
});
