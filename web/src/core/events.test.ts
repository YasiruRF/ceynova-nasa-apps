import { afterEach, describe, expect, it, vi } from 'vitest';
import { eventsFromIntervals, nextEvents } from './events';
import { createGeometricHorizon } from './observer';
import { EARTH_DISK_RADIUS_KM, sitePositionKm } from './geometry';
import * as visibility from './visibility';
import type { CoverageRange, DataGap, IntervalsResult, NextEventsDependencies, VisState } from './types';

function result(...pieces: Array<[number, number, VisState | DataGap['reason']]>): IntervalsResult {
  const out: IntervalsResult = { intervals: [], gaps: [] };
  for (const [startMs, endMs, state] of pieces) {
    if (state === 'terrain_gap' || state === 'ephemeris_gap') out.gaps.push({ startMs, endMs, reason: state });
    else out.intervals.push({ startMs, endMs, state, startsBeforeWindow: false, endsAfterWindow: false });
  }
  return out;
}
const transitions = () => result([0, 10, 'blocked'], [10, 20, 'marginal'], [20, 30, 'clear'],
  [30, 40, 'marginal'], [40, 60, 'blocked'], [60, 70, 'marginal'], [70, 100, 'clear']);
const none = { status: 'none', event: null };
const found = (kind: 'rise' | 'set', earliestMs: number, latestMs: number) => ({ status: 'found', event: { kind, earliestMs, latestMs } });
afterEach(() => vi.restoreAllMocks());

describe('event ranges and strict forward movement', () => {
  it('finds the first completed rise and set uncertainty ranges independently', () => {
    const r = eventsFromIntervals(transitions(), 0, 100, 0.25);
    expect(r.rise).toEqual(found('rise', 10, 20)); expect(r.set).toEqual(found('set', 30, 40));
    expect(r.coverage).toEqual({ ranges: [{ startMs: 0, endMs: 100 }], knownMs: 100, missingMs: 0, fraction: 1 });
  });

  it.each(['clear', 'blocked', 'marginal'] as const)('returns none for complete always-%s coverage', (state) => {
    const r = eventsFromIntervals(result([0, 100, state]), 0, 100, 0.25);
    expect(r.rise).toEqual(none); expect(r.set).toEqual(none);
  });

  it('joins adjacent marginal records into the entire uncertainty band', () => {
    const r = eventsFromIntervals(result([0, 10, 'blocked'], [10, 15, 'marginal'], [15, 20, 'marginal'], [20, 100, 'clear']), 0, 100, 0.25);
    expect(r.rise).toEqual(found('rise', 10, 20));
  });

  it.each([10, 15, 20])('skips the earlier/ongoing rise band at fromMs=%f', (fromMs) => {
    const r = eventsFromIntervals(transitions(), fromMs, 100, 0.25);
    expect(r.rise).toEqual(found('rise', 60, 70));
    expect(r.set).toEqual(found('set', 30, 40));
    for (const candidate of [r.rise, r.set]) if (candidate.status === 'found') expect(candidate.event.earliestMs).toBeGreaterThan(fromMs);
  });

  it('never returns the same boundary after stepping to a found earliest time', () => {
    const first = eventsFromIntervals(transitions(), 0, 100, 0.25).rise;
    if (first.status !== 'found') throw Error('expected first rise');
    const second = eventsFromIntervals(transitions(), first.event.earliestMs, 100, 0.25).rise;
    expect(second).toEqual(found('rise', 60, 70));
    expect(eventsFromIntervals(transitions(), 60, 100, 0.25).rise).toEqual(none);
  });

  it.each(['blocked', 'clear'] as const)('does not invent an event for a marginal excursion from %s', (state) => {
    const r = eventsFromIntervals(result([0, 10, state], [10, 20, 'marginal'], [20, 100, state]), 0, 100, 0.25);
    expect(r.rise).toEqual(none); expect(r.set).toEqual(none);
  });

  it('recognizes established zero-margin direct transitions as degenerate ranges', () => {
    const r = result([0, 40, 'blocked'], [40, 70, 'clear'], [70, 100, 'blocked']);
    const events = eventsFromIntervals(r, 0, 100, 0);
    expect(events.rise).toEqual(found('rise', 40, 40)); expect(events.set).toEqual(found('set', 70, 70));
    expect(eventsFromIntervals(r, 40, 100, 0).rise).toEqual(none);
    expect(eventsFromIntervals(r, 40, 100, 0).set).toEqual(found('set', 70, 70));
    expect(eventsFromIntervals(r, 0, 100, 0.25).rise).toMatchObject({ status: 'incomplete', reason: 'unresolved_transition', event: null });
  });
});

describe('gaps and clipped searches', () => {
  it('does not confirm a later observed event as next when an earlier gap could hide another', () => {
    const r = eventsFromIntervals(result([0, 5, 'ephemeris_gap'], [5, 10, 'blocked'], [10, 20, 'marginal'], [20, 100, 'clear']), 0, 100, 0.25);
    expect(r.rise).toEqual({ status: 'incomplete', reason: 'data_gap', event: null });
    expect(r.set).toEqual({ status: 'incomplete', reason: 'data_gap', event: null });
  });

  it('preserves an already-confirmed next event when a gap occurs afterwards', () => {
    const r = eventsFromIntervals(result([0, 10, 'blocked'], [10, 20, 'marginal'], [20, 30, 'clear'], [30, 40, 'terrain_gap'], [40, 100, 'clear']), 0, 100, 0.25);
    expect(r.rise).toEqual(found('rise', 10, 20));
    expect(r.set).toEqual({ status: 'incomplete', reason: 'data_gap', event: null });
    expect(r.coverage.fraction).toBe(0.9);
  });

  it('tracks the two kinds separately when a set precedes the gap', () => {
    const r = eventsFromIntervals(result([0, 10, 'clear'], [10, 20, 'marginal'], [20, 30, 'blocked'], [30, 40, 'terrain_gap'], [40, 100, 'blocked']), 0, 100, 0.25);
    expect(r.set).toEqual(found('set', 10, 20));
    expect(r.rise.status).toBe('incomplete');
  });

  it('never joins marginal bands or direct transitions across gaps', () => {
    const withBand = result([0, 10, 'blocked'], [10, 15, 'marginal'], [15, 16, 'terrain_gap'], [16, 20, 'marginal'], [20, 100, 'clear']);
    expect(eventsFromIntervals(withBand, 0, 100, 0.25).rise.status).toBe('incomplete');
    const direct = result([0, 10, 'blocked'], [10, 20, 'ephemeris_gap'], [20, 100, 'clear']);
    expect(eventsFromIntervals(direct, 0, 100, 0).rise.status).toBe('incomplete');
  });

  it.each([15, 20])('withholds a rise whose marginal band is clipped at searchEndMs=%f', (end) => {
    const r = eventsFromIntervals(result([0, 10, 'blocked'], [10, 20, 'marginal'], [20, 100, 'clear']), 0, end, 0.25);
    expect(r.rise).toEqual({ status: 'incomplete', reason: 'clipped_transition', event: null });
    expect(r.set).toEqual(none);
  });

  it('withholds a clipped future set but skips a band already ongoing at the search start', () => {
    const future = eventsFromIntervals(result([0, 10, 'clear'], [10, 100, 'marginal']), 0, 100, 0.25);
    expect(future.set).toEqual({ status: 'incomplete', reason: 'clipped_transition', event: null });
    expect(future.rise).toEqual(none);
    const ongoing = eventsFromIntervals(result([0, 100, 'marginal']), 10, 90, 0.25);
    expect(ongoing.rise).toEqual(none); expect(ongoing.set).toEqual(none);
  });

  it('does not let gaps outside the requested search contaminate a covered subwindow', () => {
    const r = result([0, 5, 'terrain_gap'], [5, 10, 'blocked'], [10, 20, 'marginal'], [20, 90, 'clear'], [90, 100, 'ephemeris_gap']);
    const events = eventsFromIntervals(r, 5, 90, 0.25);
    expect(events.rise).toEqual(found('rise', 10, 20)); expect(events.set).toEqual(none);
    expect(events.coverage.fraction).toBe(1);
  });
});

describe('event validation and immutable data', () => {
  it.each([[100, 100], [100, 0]])('rejects empty/reversed pure searches %f..%f with RangeError', (fromMs, searchEndMs) => {
    expect(() => eventsFromIntervals(transitions(), fromMs, searchEndMs, 0.25)).toThrow(RangeError);
  });

  it('rejects malformed partitions, windows and margins rather than returning none', () => {
    for (const r of [{ intervals: [], gaps: [] }, result([0, 40, 'blocked'], [50, 100, 'clear']),
      result([0, 60, 'clear'], [40, 100, 'terrain_gap']), result([50, 100, 'clear'], [0, 50, 'blocked'])]) {
      expect(() => eventsFromIntervals(r, 0, 100, 0.25)).toThrow(RangeError);
    }
    expect(() => eventsFromIntervals(transitions(), 100, 0, 0.25)).toThrow();
    expect(() => eventsFromIntervals(transitions(), 0, 100, NaN)).toThrow();
    expect(() => eventsFromIntervals(transitions(), 0, 100, -1)).toThrow();
    expect(() => eventsFromIntervals(transitions(), 0, Infinity, 0.25)).toThrow();
    const clippedBand = transitions(); clippedBand.intervals[1].endsAfterWindow = true;
    expect(() => eventsFromIntervals(clippedBand, 0, 100, 0.25)).toThrow('clipping flag');
  });

  it('leaves frozen input records unchanged when clipping and merging bands', () => {
    const r = result([0, 10, 'blocked'], [10, 15, 'marginal'], [15, 20, 'marginal'], [20, 100, 'clear']);
    const before = JSON.stringify(r);
    r.intervals.forEach(Object.freeze); Object.freeze(r.intervals); Object.freeze(r.gaps); Object.freeze(r);
    expect(eventsFromIntervals(r, 5, 90, 0.25).rise).toEqual(found('rise', 10, 20));
    expect(JSON.stringify(r)).toBe(before);
  });
});

function dependencies(fromMs: number, searchEndMs: number, coverageRanges?: CoverageRange[]): NextEventsDependencies {
  const site = { id: 'synthetic', latDeg: 0, lonDegEast: 0 };
  const radius = 400000, observer = sitePositionKm(0, 0, 2);
  const angularRadius = Math.asin(EARTH_DISK_RADIUS_KM / radius) * 180 / Math.PI;
  return { scenario: { siteId: site.id, landerClass: 'medium', startMs: fromMs }, horizon: createGeometricHorizon(site, 'medium', 2), marginDeg: 0.25,
    visibility: { site, observerHeightM: 2, coverageRanges: coverageRanges ?? [{ startMs: fromMs, endMs: searchEndMs }],
      sampleAt: (t) => {
        // Synthetic Earth at fixed topocentric range; analytic upper-limb clearance crosses zero at +60 s.
        const elevation = ((t - fromMs - 60000) / 60000 - angularRadius) * Math.PI / 180;
        return { sunUnit: [1, 0, 0], sunDistKm: 150000000,
          earthKm: [observer[0] + radius * Math.sin(elevation), 0, radius * Math.cos(elevation)] };
      } } };
}

describe('public nextEvents and T2.3 integration', () => {
  const from = Date.UTC(2026, 10, 15), end = from + 120000;
  it.each([
    ['equal bounds', from, from, from],
    ['reversed bounds', end, from, from],
    ['anchor after fromMs', from, end, from + 1],
    ['anchor at searchEndMs', from, end, end],
  ] as const)('rejects %s before calling T2.3', (_label, fromMs, searchEndMs, anchorMs) => {
    const compute = vi.spyOn(visibility, 'intervals');
    const deps = dependencies(from, end);
    expect(() => nextEvents('earth', fromMs, searchEndMs,
      { ...deps, scenario: { ...deps.scenario, startMs: anchorMs } })).toThrow(RangeError);
    expect(compute).not.toHaveBeenCalled();
  });

  it('uses absolute searchEndMs and delegates to the real T2.3 context/altitude pipeline once', () => {
    const compute = vi.spyOn(visibility, 'intervals');
    const deps = dependencies(from, end);
    const r = nextEvents('earth', from, end, deps);
    expect(compute).toHaveBeenCalledTimes(1);
    expect(compute.mock.calls[0][1]).toEqual({ siteId: 'synthetic', landerClass: 'medium', startMs: from, durationMs: 120000 });
    expect(compute.mock.calls[0][4]).toBe(deps.visibility);
    expect(r.rise.status).toBe('found'); expect(r.set).toEqual(none);
    if (r.rise.status !== 'found') throw Error('expected rise');
    expect(Math.abs(r.rise.event.earliestMs - from - 45000)).toBeLessThan(1000);
    expect(Math.abs(r.rise.event.latestMs - from - 75000)).toBeLessThan(1000);
    const next = nextEvents('earth', r.rise.event.earliestMs, end, deps);
    expect(next.rise).toEqual(none);
  });

  it('preserves real T2.3 coverage holes before and after the candidate', () => {
    const before = nextEvents('earth', from, end, dependencies(from, end, [{ startMs: from + 20000, endMs: end }]));
    expect(before.rise.status).toBe('incomplete');
    const after = nextEvents('earth', from, end, dependencies(from, end,
      [{ startMs: from, endMs: from + 90000 }, { startMs: from + 100000, endMs: end }]));
    expect(after.rise.status).toBe('found'); expect(after.set.status).toBe('incomplete');
  });

  it('does not rediscover the same rise after root estimates from shifted initial searches', () => {
    const deps = dependencies(from, end);
    for (const offset of [1, 1234, ...Array.from({ length: 79 }, (_, i) => i * 569), 44900]) {
      const first = nextEvents('earth', from + offset, end, deps).rise;
      expect(first.status).toBe('found');
      if (first.status !== 'found') throw Error('expected rise');
      expect(nextEvents('earth', first.event.earliestMs, end, deps).rise).toEqual(none);
    }
  });

  it('propagates invalid observer inputs and sampler errors without disguising them as no event', () => {
    const deps = dependencies(from, end);
    expect(() => nextEvents('earth', from, end, { ...deps, visibility: { ...deps.visibility, observerHeightM: 3 } })).toThrow();
    expect(() => nextEvents('earth', from, end, { ...deps, visibility: { ...deps.visibility, sampleAt: () => { throw Error('broken sampler'); } } })).toThrow('broken sampler');
    expect(() => nextEvents('earth', from, end, { ...deps, scenario: { ...deps.scenario, startMs: from + 1 } })).toThrow('observation start');
  });
});
