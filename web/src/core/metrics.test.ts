import { describe, expect, it } from 'vitest';
import { metrics } from './metrics';
import { intervalsFromSky } from './visibility';
import { createGeometricHorizon } from './observer';
import type { DataGap, IntervalsResult, VisState } from './types';

type State = VisState | DataGap['reason'];
function result(...pieces: Array<[number, number, State]>): IntervalsResult {
  const out: IntervalsResult = { intervals: [], gaps: [] };
  for (const [startMs, endMs, state] of pieces) {
    if (state === 'terrain_gap' || state === 'ephemeris_gap') out.gaps.push({ startMs, endMs, reason: state });
    else out.intervals.push({ startMs, endMs, state, startsBeforeWindow: false, endsAfterWindow: false });
  }
  return out;
}
const window = { startMs: 0, endMs: 100 };
const constant = (state: State) => result([0, 100, state]);

describe('complete Part06 metrics', () => {
  it.each(['clear', 'blocked', 'marginal'] as const)('handles always %s without inventing runs', (state) => {
    const r = metrics(constant(state), constant(state), window);
    expect(r.sun.status).toBe('complete'); expect(r.earth.status).toBe('complete'); expect(r.combined.status).toBe('complete');
    expect(r.sun.coverage).toEqual({ ranges: [window], knownMs: 100, missingMs: 0, fraction: 1 });
    expect(r.sun.knownDurationsMs).toEqual({ clear: state === 'clear' ? 100 : 0, marginal: state === 'marginal' ? 100 : 0, blocked: state === 'blocked' ? 100 : 0 });
    const cautious = state === 'clear' ? 1 : 0, optimistic = state === 'blocked' ? 0 : 1;
    expect(r.sun.values).toEqual({
      visibleFraction: { cautious, optimistic },
      longestVisibleMs: { cautious: 100 * cautious, optimistic: 100 * optimistic },
      longestOutageMs: { cautious: 100 * (1 - cautious), optimistic: 100 * (1 - optimistic) },
      outageCount: { cautious: 1 - cautious, optimistic: 1 - optimistic },
    });
    expect(r.combined.values).toEqual({ bothVisibleFraction: { cautious, optimistic },
      neitherVisibleFraction: { cautious: 1 - cautious, optimistic: 1 - optimistic },
      longestBothVisibleMs: { cautious: cautious * 100, optimistic: optimistic * 100 },
      longestNeitherVisibleMs: { cautious: (1 - cautious) * 100, optimistic: (1 - optimistic) * 100 } });
  });

  it('calculates exact durations, fractions, maxima and counts from the same boundaries', () => {
    const s = result([0, 10, 'clear'], [10, 30, 'marginal'], [30, 40, 'blocked'], [40, 50, 'marginal'], [50, 80, 'clear'], [80, 100, 'blocked']);
    const r = metrics(s, constant('clear'), window);
    expect(r.sun.knownDurationsMs).toEqual({ clear: 40, marginal: 30, blocked: 30 });
    expect(r.sun.values).toEqual({ visibleFraction: { cautious: 0.4, optimistic: 0.7 },
      longestVisibleMs: { cautious: 30, optimistic: 40 }, longestOutageMs: { cautious: 40, optimistic: 20 },
      outageCount: { cautious: 2, optimistic: 2 } });
  });

  it('merges touching runs under each interpretation across adjacent classifications', () => {
    const s = result([0, 10, 'clear'], [10, 20, 'clear'], [20, 30, 'marginal'], [30, 40, 'marginal'], [40, 50, 'blocked'], [50, 60, 'blocked']);
    const r = metrics(s, s, { startMs: 0, endMs: 60 });
    expect(r.sun.values!.longestVisibleMs).toEqual({ cautious: 20, optimistic: 40 });
    expect(r.sun.values!.longestOutageMs).toEqual({ cautious: 40, optimistic: 20 });
    expect(r.sun.values!.outageCount).toEqual({ cautious: 1, optimistic: 1 });
  });

  it('clips broader partitions and counts an outage already underway at the requested start', () => {
    const s = result([0, 50, 'clear'], [50, 100, 'blocked']);
    const clipped = metrics(s, s, { startMs: 25, endMs: 75 });
    expect(clipped.windowMs).toBe(50);
    expect(clipped.sun.values!.visibleFraction).toEqual({ cautious: 0.5, optimistic: 0.5 });
    expect(clipped.sun.values!.longestOutageMs).toEqual({ cautious: 25, optimistic: 25 });
    const underway = metrics(s, s, { startMs: 60, endMs: 90 });
    expect(underway.sun.values!.outageCount).toEqual({ cautious: 1, optimistic: 1 });
    expect(underway.sun.values!.longestOutageMs).toEqual({ cautious: 30, optimistic: 30 });
  });

  it('allows optimistic outage counts to increase or decrease rather than calling them bounds', () => {
    const split = result([0, 20, 'blocked'], [20, 40, 'marginal'], [40, 60, 'blocked'], [60, 100, 'clear']);
    const vanish = result([0, 20, 'marginal'], [20, 40, 'clear'], [40, 60, 'marginal'], [60, 100, 'clear']);
    expect(metrics(split, split, window).sun.values!.outageCount).toEqual({ cautious: 1, optimistic: 2 });
    expect(metrics(vanish, vanish, window).sun.values!.outageCount).toEqual({ cautious: 2, optimistic: 0 });
  });

  it('sweeps asynchronous boundaries for both and neither without a sampling grid', () => {
    const s = result([0, 30, 'clear'], [30, 60, 'marginal'], [60, 100, 'blocked']);
    const e = result([0, 20, 'blocked'], [20, 50, 'marginal'], [50, 80, 'clear'], [80, 100, 'blocked']);
    const r = metrics(s, e, window);
    expect(r.combined.values).toEqual({ bothVisibleFraction: { cautious: 0, optimistic: 0.4 },
      neitherVisibleFraction: { cautious: 0.4, optimistic: 0.2 }, longestBothVisibleMs: { cautious: 0, optimistic: 40 },
      longestNeitherVisibleMs: { cautious: 20, optimistic: 20 } });
    expect(r.combined.knownStatePairsMs).toEqual({ clear: { clear: 0, marginal: 10, blocked: 20 },
      marginal: { clear: 10, marginal: 20, blocked: 0 }, blocked: { clear: 20, marginal: 0, blocked: 20 } });
    expect(Object.values(r.combined.knownStatePairsMs).flatMap(Object.values).reduce((a, b) => a + b, 0)).toBe(100);
  });
});

describe('missing-data policy', () => {
  const partial = result([0, 40, 'clear'], [40, 60, 'terrain_gap'], [60, 100, 'blocked']);
  it.each(['sun', 'earth'] as const)('withholds only affected full-window sections for a %s gap', (body) => {
    const other = body === 'sun' ? 'earth' : 'sun';
    const r = metrics(body === 'sun' ? partial : constant('clear'), body === 'earth' ? partial : constant('clear'), window);
    expect(r[body].status).toBe('incomplete'); expect(r[body].values).toBeNull();
    expect(r[body].coverage).toEqual({ ranges: [{ startMs: 0, endMs: 40 }, { startMs: 60, endMs: 100 }], knownMs: 80, missingMs: 20, fraction: 0.8 });
    expect(r[body].knownDurationsMs).toEqual({ clear: 40, marginal: 0, blocked: 40 });
    expect(r[other].status).toBe('complete'); expect(r[other].values!.visibleFraction.cautious).toBe(1);
    expect(r.combined.status).toBe('incomplete'); expect(r.combined.values).toBeNull();
    expect(r.combined.coverage.knownMs).toBe(80);
  });

  it('uses the intersection of known periods, not min(total known Sun, total known Earth)', () => {
    const s = result([0, 40, 'ephemeris_gap'], [40, 100, 'clear']);
    const e = result([0, 60, 'blocked'], [60, 100, 'terrain_gap']);
    const r = metrics(s, e, window);
    expect(r.sun.coverage.knownMs).toBe(60); expect(r.earth.coverage.knownMs).toBe(60);
    expect(r.combined.coverage).toEqual({ ranges: [{ startMs: 40, endMs: 60 }], knownMs: 20, missingMs: 80, fraction: 0.2 });
    expect(r.combined.knownStatePairsMs.clear.blocked).toBe(20);
    expect(r.combined.values).toBeNull();
  });

  it('reports joint and completely missing coverage without zero-valued unavailable metrics', () => {
    const joint = metrics(partial, partial, window);
    expect(joint.combined.coverage.knownMs).toBe(80);
    const missing = metrics(constant('ephemeris_gap'), constant('terrain_gap'), window);
    for (const section of [missing.sun, missing.earth, missing.combined]) {
      expect(section.status).toBe('incomplete'); expect(section.values).toBeNull();
      expect(section.coverage).toEqual({ ranges: [], knownMs: 0, missingMs: 100, fraction: 0 });
    }
  });

  it('ignores gaps outside the requested subwindow but conserves every known state duration', () => {
    const r = metrics(partial, partial, { startMs: 0, endMs: 30 });
    expect(r.sun.status).toBe('complete'); expect(r.combined.status).toBe('complete');
    for (const section of [r.sun, r.earth]) {
      expect(Object.values(section.knownDurationsMs).reduce((a, b) => a + b, 0)).toBe(section.coverage.knownMs);
      expect(section.coverage.knownMs + section.coverage.missingMs).toBe(r.windowMs);
    }
  });
});

describe('partition integrity and purity', () => {
  it.each([[50, 50], [60, 50]])('rejects nonpositive metric windows %f..%f without a fraction', (startMs, endMs) => {
    expect(() => metrics(constant('clear'), constant('clear'), { startMs, endMs })).toThrow(RangeError);
  });

  it('rejects malformed data instead of reordering or repairing it', () => {
    const malformed: IntervalsResult[] = [
      { intervals: [], gaps: [] },
      result([0, 40, 'clear'], [50, 100, 'blocked']),
      result([0, 60, 'clear'], [40, 100, 'ephemeris_gap']),
      result([50, 100, 'clear'], [0, 50, 'clear']),
      result([0, 0, 'clear'], [0, 100, 'blocked']),
      result([0, Infinity, 'clear']),
      result([0, 100, 'other' as VisState]),
      { intervals: constant('clear').intervals, gaps: undefined! },
      { intervals: [{ ...constant('clear').intervals[0], startsBeforeWindow: undefined! }], gaps: [] },
    ];
    for (const s of malformed) expect(() => metrics(s, constant('clear'), window)).toThrow(RangeError);
    expect(() => metrics(constant('clear'), constant('clear'), { startMs: 50, endMs: 40 })).toThrow();
    expect(() => metrics(constant('clear'), constant('clear'), { startMs: -1, endMs: 100 })).toThrow();
    const badBoundary = result([0, 50, 'clear'], [50, 100, 'blocked']);
    badBoundary.intervals[0].endBoundary = 'data_gap';
    expect(() => metrics(badBoundary, constant('clear'), window)).toThrow('inconsistent end boundary');
  });

  it('does not mutate frozen inputs and gives returned coverage/window independent ownership', () => {
    const s = result([0, 25, 'clear'], [25, 75, 'marginal'], [75, 100, 'blocked']);
    s.intervals.forEach(Object.freeze); Object.freeze(s.intervals); Object.freeze(s.gaps); Object.freeze(s);
    const requested = Object.freeze({ startMs: 10, endMs: 90 });
    const before = JSON.stringify(s);
    const r = metrics(s, s, requested);
    expect(JSON.stringify(s)).toBe(before);
    r.window.startMs = 20; r.sun.coverage.ranges[0].startMs = 30;
    expect(requested.startMs).toBe(10); expect(s.intervals[0].startMs).toBe(0);
  });
});

it('consumes the actual T2.3 result including root boundaries and explicit coverage gaps', () => {
  const h = createGeometricHorizon({ id: 'synthetic', latDeg: 0, lonDegEast: 0 }, 'medium', 2);
  const sky = (c: number) => ({ azDeg: 0, elDeg: c - 1, angRadDeg: 1, distKm: 100000 });
  const sun = intervalsFromSky(0, 600000, (t) => sky((t - 300000) / 300000), h, 0.25);
  const earth = intervalsFromSky(0, 600000, () => sky(2), h, 0.25);
  const r = metrics(sun, earth, { startMs: 0, endMs: 600000 });
  expect(r.sun.values!.visibleFraction.cautious).toBeCloseTo(0.375, 3);
  expect(r.sun.values!.visibleFraction.optimistic).toBeCloseTo(0.625, 3);
  expect(r.sun.values!.outageCount).toEqual({ cautious: 1, optimistic: 1 });
  const partial = intervalsFromSky(0, 600000, () => sky(2), h, 0.25, [{ startMs: 100000, endMs: 600000 }]);
  expect(metrics(sun, partial, { startMs: 0, endMs: 600000 }).combined.values).toBeNull();
});
