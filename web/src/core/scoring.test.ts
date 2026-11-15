import { afterEach, describe, expect, it, vi } from 'vitest';
import { constraintChecks, delayExplorer, evaluate, EXAMPLE_PROFILES } from './scoring';
import { SCORING_LIMITS } from './config';
import { metrics } from './metrics';
import * as metricModule from './metrics';
import * as partitionModule from './intervalPartition';
import * as visibility from './visibility';
import type { Constraints, ConstraintProfile } from './scoringTypes';
import type { DataGap, IntervalsResult, VisState } from './types';

// All inputs are synthetic. The tests need no DEM, SPICE, NASA query or live service.
function source(...pieces: Array<[number, number, VisState | DataGap['reason']]>): IntervalsResult {
  const out: IntervalsResult = { intervals: [], gaps: [] };
  for (const [startMs, endMs, state] of pieces) {
    if (state === 'terrain_gap' || state === 'ephemeris_gap') out.gaps.push({ startMs, endMs, reason: state });
    else out.intervals.push({ startMs, endMs, state, startsBeforeWindow: false, endsAfterWindow: false });
  }
  return out;
}
const constant = (state: VisState, end = 100) => source([0, end, state]);
const sun = () => source([0, 40, 'clear'], [40, 60, 'marginal'], [60, 100, 'blocked']);
const earth = () => source([0, 10, 'clear'], [10, 20, 'marginal'], [20, 50, 'blocked'], [50, 100, 'clear']);
const missing = () => source([0, 20, 'clear'], [20, 30, 'terrain_gap'], [30, 100, 'clear']);
const window = { startMs: 0, endMs: 100 };
const measured = () => metrics(sun(), earth(), window);
const profile = (constraints: Constraints, durationMs = 100): ConstraintProfile => ({ durationMs, constraints });
const DAY = 86_400_000;
function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object') { Object.values(value).forEach(deepFreeze); Object.freeze(value); }
  return value;
}
afterEach(() => vi.restoreAllMocks());

describe('constraint checks and model outcomes', () => {
  it.each([['clear', 'Confirmed'], ['blocked', 'Fail'], ['marginal', 'Possible']] as const)
  ('evaluates an always-%s mission as %s without adding a new metric', (state, outcome) => {
    const m = metrics(constant(state), constant(state), window);
    expect(evaluate(profile({ minSunFraction: 0.5, maxDarknessMs: 50 }), m).outcome).toBe(outcome);
  });

  it.each([
    ['Confirmed', { minSunFraction: 0.4, maxDarknessMs: 60 }],
    ['Possible', { minSunFraction: 0.5, maxDarknessMs: 50 }],
    ['Fail', { minSunFraction: 0.7 }],
    ['Fail', { maxEarthBlackoutMs: 25 }],
  ] as const)('reports %s for the selected requirements', (outcome, constraints) => {
    expect(evaluate(profile(constraints), measured())).toMatchObject({ status: 'complete', outcome, window, durationMs: 100 });
  });

  it('uses inclusive equality for all four constraints, with signed headroom in the original units', () => {
    const checks = constraintChecks({ minSunFraction: 0.4, maxDarknessMs: 60, maxEarthBlackoutMs: 40, minBothFraction: 0.1 }, measured());
    expect(checks.map((c) => c.key)).toEqual(['minSunFraction', 'maxDarknessMs', 'maxEarthBlackoutMs', 'minBothFraction']);
    expect(checks.every((c) => c.status === 'complete' && c.pass.cautious && c.pass.optimistic)).toBe(true);
    expect(checks.every((c) => c.status === 'complete' && c.headroom.cautious === 0)).toBe(true);
    expect(checks[0]).toMatchObject({ comparison: 'minimum', unit: 'fraction', section: 'sun', value: { cautious: 0.4, optimistic: 0.6 } });
    expect(checks[1]).toMatchObject({ comparison: 'maximum', unit: 'ms', value: { cautious: 60, optimistic: 40 }, headroom: { cautious: 0, optimistic: 20 } });
    expect(checks[2]).toMatchObject({ section: 'earth', headroom: { cautious: 0, optimistic: 10 } });
    expect(checks[3]).toMatchObject({ section: 'combined', value: { cautious: 0.1, optimistic: 0.3 } });
    if (checks[3].status === 'complete') expect(checks[3].headroom.optimistic).toBeCloseTo(0.2);
  });

  it('keeps visibility and outage directions distinct, rather than sorting interpretation pairs', () => {
    const checks = constraintChecks({ minSunFraction: 0.5, maxDarknessMs: 50, maxEarthBlackoutMs: 35 }, measured());
    expect(checks[0]).toMatchObject({ value: { cautious: 0.4, optimistic: 0.6 }, pass: { cautious: false, optimistic: true } });
    if (checks[0].status === 'complete') {
      expect(checks[0].headroom.cautious).toBeCloseTo(-0.1);
      expect(checks[0].headroom.optimistic).toBeCloseTo(0.1);
    }
    expect(checks[1]).toMatchObject({ value: { cautious: 60, optimistic: 40 }, pass: { cautious: false, optimistic: true }, headroom: { cautious: -10, optimistic: 10 } });
    expect(checks[2]).toMatchObject({ pass: { cautious: false, optimistic: true }, headroom: { cautious: -5, optimistic: 5 } });
  });

  it('handles zero and one fraction limits and zero allowable outage without a missing-data shortcut', () => {
    const clear = metrics(constant('clear'), constant('clear'), window);
    expect(evaluate(profile({ minSunFraction: 1, minBothFraction: 1, maxDarknessMs: 0, maxEarthBlackoutMs: 0 }), clear).outcome).toBe('Confirmed');
    const blocked = metrics(constant('blocked'), constant('blocked'), window);
    expect(evaluate(profile({ minSunFraction: 0, minBothFraction: 0, maxDarknessMs: 100 }), blocked).outcome).toBe('Confirmed');
  });

  it('allows fractional duration thresholds, with millisecond headroom and no UI conversion', () => {
    const c = constraintChecks({ maxDarknessMs: 50.5 }, measured())[0];
    expect(c).toMatchObject({ headroom: { cautious: -9.5, optimistic: 10.5 }, unit: 'ms' });
  });

  it('does not let input key order change the check ordering', () => {
    const a = constraintChecks({ minSunFraction: 0.5, minBothFraction: 0.2 }, measured());
    const b = constraintChecks({ minBothFraction: 0.2, minSunFraction: 0.5 }, measured());
    expect(a).toEqual(b);
  });
});

describe('required-section incompleteness', () => {
  it('evaluates Sun-only requirements despite missing Earth and combined values', () => {
    const m = metrics(sun(), missing(), window);
    expect(m.earth.values).toBeNull(); expect(m.combined.values).toBeNull();
    expect(evaluate(profile({ minSunFraction: 0.5, maxDarknessMs: 50 }), m)).toMatchObject({ status: 'complete', outcome: 'Possible' });
  });

  it('evaluates Earth-only requirements despite missing Sun coverage', () => {
    const m = metrics(missing(), earth(), window);
    expect(evaluate(profile({ maxEarthBlackoutMs: 40 }), m)).toMatchObject({ status: 'complete', outcome: 'Confirmed' });
  });

  it.each([
    ['sun', { minSunFraction: 0 }], ['sun', { maxDarknessMs: 100 }],
    ['earth', { maxEarthBlackoutMs: 100 }], ['combined', { minBothFraction: 0 }],
  ] as const)('withholds the outcome when required %s metrics are unavailable', (section, constraints) => {
    const m = section === 'earth' ? metrics(sun(), missing(), window) : metrics(missing(), earth(), window);
    const r = evaluate(profile(constraints), m);
    expect(r).toMatchObject({ status: 'incomplete', outcome: null });
    expect(r.checks[0]).toMatchObject({ status: 'incomplete', value: null, pass: null, headroom: null,
      reason: 'metric_unavailable', coverage: { missingMs: 10, fraction: 0.9 } });
  });

  it('preserves a known failing check but does not report Fail when another active check is unavailable', () => {
    const m = metrics(sun(), missing(), window);
    const r = evaluate(profile({ minSunFraction: 0.8, maxEarthBlackoutMs: 0 }), m);
    expect(r.status).toBe('incomplete'); expect(r.outcome).toBeNull();
    expect(r.checks[0]).toMatchObject({ status: 'complete', pass: { cautious: false, optimistic: false } });
    expect(r.checks[1]).toMatchObject({ status: 'incomplete', value: null, pass: null, headroom: null });
  });
});

describe('input validation and example provenance', () => {
  it.each([
    {}, { minSunFraction: undefined }, { minSunFraction: NaN }, { minSunFraction: Infinity },
    { minSunFraction: -0.1 }, { minSunFraction: 1.01 }, { maxDarknessMs: -1 },
    { maxEarthBlackoutMs: Infinity }, { minBothFraction: 2 },
    { minEarthFraction: 0.5 }, { unknown: undefined, minSunFraction: 0.5 },
    { maxDarknessMs: '10' }, { minSunFraction: true },
  ])('rejects empty, unsupported or invalid constraints %j', (constraints) => {
    expect(() => evaluate(profile(constraints as unknown as Constraints), measured())).toThrow(RangeError);
  });

  it('rejects inherited/symbol constraints and accepts a nonempty null-prototype record', () => {
    expect(() => constraintChecks(Object.create({ minSunFraction: 0.5 }), measured())).toThrow();
    expect(() => constraintChecks({ minSunFraction: 0.5, [Symbol('unsupported')]: 1 }, measured())).toThrow('unsupported');
    const constraints = Object.assign(Object.create(null), { minSunFraction: 0.5 });
    expect(constraintChecks(constraints, measured())).toHaveLength(1);
  });

  it.each([0, -1, NaN, Infinity, 0.5, SCORING_LIMITS.maxMissionDurationMs + 1])('rejects invalid profile duration %f', (ms) => {
    expect(() => evaluate(profile({ minSunFraction: 0.5 }, ms), measured())).toThrow(RangeError);
  });

  it('requires exact profile/window duration compatibility and consistent metric windows', () => {
    expect(() => evaluate(profile({ minSunFraction: 0.5 }, 99), measured())).toThrow('profile duration');
    const m = measured(); m.windowMs = 101;
    expect(() => evaluate(profile({ minSunFraction: 0.5 }, 101), m)).toThrow('windowMs');
    expect(() => evaluate(null!, measured())).toThrow(RangeError);
  });

  it('rejects malformed active metric values/coverage instead of changing them into incompleteness', () => {
    for (const change of ['reverse', 'nan', 'range', 'null', 'coverage'] as const) {
      const m = measured();
      if (change === 'reverse') m.sun.values!.visibleFraction = { cautious: 0.6, optimistic: 0.4 };
      if (change === 'nan') m.sun.values!.visibleFraction.cautious = NaN;
      if (change === 'range') m.sun.values!.visibleFraction.optimistic = 1.1;
      if (change === 'null') (m.sun as { values: unknown }).values = null;
      if (change === 'coverage') m.sun.coverage.knownMs = 99;
      expect(() => evaluate(profile({ minSunFraction: 0.5 }), m)).toThrow(RangeError);
    }
    const reverseOutage = measured(); reverseOutage.sun.values!.longestOutageMs = { cautious: 40, optimistic: 60 };
    expect(() => evaluate(profile({ maxDarknessMs: 50 }), reverseOutage)).toThrow('reversed');
    const partial = metrics(missing(), earth(), window);
    (partial.sun as { values: unknown }).values = measured().sun.values;
    expect(() => evaluate(profile({ minSunFraction: 0.5 }), partial)).toThrow('null values');
  });

  it('retains all four labelled immutable example presets and reasonable existing defaults', () => {
    expect(EXAMPLE_PROFILES.map((p) => p.id)).toEqual(['short-sortie', 'long-duration', 'comms-critical', 'survive-the-night']);
    expect(EXAMPLE_PROFILES.map((p) => p.durationMs / DAY)).toEqual([3, 28, 14, 14]);
    expect(EXAMPLE_PROFILES[0].constraints).toEqual({ minSunFraction: 0.8, maxEarthBlackoutMs: 6 * 3600000 });
    expect(EXAMPLE_PROFILES[1].constraints).toEqual({ minSunFraction: 0.5, maxDarknessMs: 120 * 3600000 });
    expect(EXAMPLE_PROFILES[2].constraints).toEqual({ maxEarthBlackoutMs: 12 * 3600000, minBothFraction: 0.4 });
    expect(EXAMPLE_PROFILES[3].constraints).toEqual({ maxDarknessMs: 48 * 3600000 });
    expect(Object.isFrozen(EXAMPLE_PROFILES)).toBe(true);
    for (const p of EXAMPLE_PROFILES) {
      expect(p).toMatchObject({ example: true, label: 'example profile', provenance: 'assumption' });
      expect(Object.isFrozen(p)).toBe(true); expect(Object.isFrozen(p.constraints)).toBe(true);
      const m = metrics(constant('clear', p.durationMs), constant('clear', p.durationMs), { startMs: 0, endMs: p.durationMs });
      expect(evaluate(p, m).outcome).toBe('Confirmed');
    }
  });

  it('does not mutate frozen inputs or share returned value/coverage objects with them', () => {
    const m = deepFreeze(measured()), p = deepFreeze(profile({ minSunFraction: 0.5 }));
    const before = JSON.stringify({ m, p }), a = evaluate(p, m), b = evaluate(p, m);
    expect(a).toEqual(b); expect(JSON.stringify({ m, p })).toBe(before);
    a.window.startMs = 50; a.checks[0].coverage.ranges[0].startMs = 20;
    if (a.checks[0].status === 'complete') a.checks[0].value.cautious = 0.9;
    expect(m.window.startMs).toBe(0); expect(m.sun.values!.visibleFraction.cautious).toBe(0.4);
  });
});

describe('delay explorer overlap queries', () => {
  const whole = () => source([0, 10, 'clear'], [10, 20, 'marginal'], [20, 40, 'blocked'], [40, 100, 'clear']);
  it('clips starts/ends within intervals and uses exact cautious run durations', () => {
    const r = delayExplorer(whole(), { candidateStarts: { startMs: 5, endMs: 36 }, durationMs: 30, stepMs: 10 });
    expect(r.observationWindow).toEqual({ startMs: 5, endMs: 65 });
    expect(r.points.map((p) => p.startMs)).toEqual([5, 15, 25, 35]);
    expect(r.points.map((p) => p.longestDarknessMs)).toEqual([25, 25, 15, 5]);
    r.points.forEach((p, i) => {
      expect(p.status).toBe('complete'); expect(p.coverage.fraction).toBe(1);
      expect(p.sunFractionCautious).toBeCloseTo([1 / 6, 1 / 6, 0.5, 5 / 6][i]);
      expect(Object.values(p.knownDurationsMs).reduce((a, b) => a + b, 0)).toBe(30);
    });
  });

  it('uses half-open candidate starts and requires extent through only the actual final mission', () => {
    const r = delayExplorer(constant('clear', 20), { candidateStarts: { startMs: 0, endMs: 20 }, durationMs: 10, stepMs: 10 });
    expect(r.points.map((p) => p.startMs)).toEqual([0, 10]); expect(r.observationWindow.endMs).toBe(20);
    const uneven = delayExplorer(constant('clear', 25), { candidateStarts: { startMs: 0, endMs: 21 }, durationMs: 5, stepMs: 10 });
    expect(uneven.points.map((p) => p.startMs)).toEqual([0, 10, 20]); expect(uneven.observationWindow.endMs).toBe(25);
    expect(() => delayExplorer(constant('clear', 24), { candidateStarts: { startMs: 0, endMs: 21 }, durationMs: 5, stepMs: 10 })).toThrow('cover');
    expect(delayExplorer(constant('clear', 5), { candidateStarts: { startMs: 0, endMs: 100 }, durationMs: 5, stepMs: 1000 }).points).toHaveLength(1);
    const late = 8640000000000000 - 100;
    const far = delayExplorer(source([late, late + 100, 'clear']),
      { candidateStarts: { startMs: late, endMs: late + 20 }, durationMs: 10, stepMs: 7 });
    expect(far.points.map((p) => p.startMs - late)).toEqual([0, 7, 14]);
    expect(far.points.every((p) => p.sunFractionCautious === 1)).toBe(true);
  });

  it('uses daily candidate spacing by default and supports a year of starts with later source data', () => {
    const r = delayExplorer(constant('clear', 392 * DAY), { candidateStarts: { startMs: 0, endMs: 365 * DAY }, durationMs: 28 * DAY });
    expect(r.stepMs).toBe(DAY); expect(r.points).toHaveLength(365); expect(r.points.at(-1)!.startMs).toBe(364 * DAY);
    expect(r.observationWindow.endMs).toBe(392 * DAY);
    expect(() => delayExplorer(constant('clear', 365 * DAY), { candidateStarts: { startMs: 0, endMs: 365 * DAY }, durationMs: 28 * DAY })).toThrow('cover');
  });

  it('keeps incomplete points nullable and leaves windows outside explicit gaps complete', () => {
    const s = source([0, 10, 'clear'], [10, 20, 'terrain_gap'], [20, 60, 'clear']);
    const r = delayExplorer(s, { candidateStarts: { startMs: 0, endMs: 41 }, durationMs: 15, stepMs: 20 });
    expect(r.points[0]).toMatchObject({ status: 'incomplete', sunFractionCautious: null, longestDarknessMs: null,
      coverage: { knownMs: 10, missingMs: 5 }, knownDurationsMs: { clear: 10, marginal: 0, blocked: 0 } });
    expect(r.points.slice(1).every((p) => p.status === 'complete' && p.sunFractionCautious === 1)).toBe(true);
    const between = source([0, 5, 'clear'], [5, 10, 'ephemeris_gap'], [10, 15, 'clear']);
    expect(delayExplorer(between, { candidateStarts: { startMs: 0, endMs: 11 }, durationMs: 5, stepMs: 10 }).points.every((p) => p.status === 'complete')).toBe(true);
  });

  it.each(['clear', 'blocked', 'marginal'] as const)('handles always %s and agrees with T2.4 metrics', (state) => {
    const s = constant(state), e = constant('clear');
    const r = delayExplorer(s, { candidateStarts: { startMs: 0, endMs: 51 }, durationMs: 20, stepMs: 13 });
    for (const p of r.points) {
      const m = metrics(s, e, { startMs: p.startMs, endMs: p.endMs });
      expect(p.sunFractionCautious).toBe(m.sun.values!.visibleFraction.cautious);
      expect(p.longestDarknessMs).toBe(m.sun.values!.longestOutageMs.cautious);
    }
  });

  it('agrees with T2.4 on mixed complete windows, including adjacent outage classifications', () => {
    const s = whole(), e = constant('clear');
    for (const p of delayExplorer(s, { candidateStarts: { startMs: 1, endMs: 61 }, durationMs: 30, stepMs: 7 }).points) {
      const m = metrics(s, e, { startMs: p.startMs, endMs: p.endMs });
      expect(p.sunFractionCautious).toBe(m.sun.values!.visibleFraction.cautious);
      expect(p.longestDarknessMs).toBe(m.sun.values!.longestOutageMs.cautious);
    }
  });

  it('does not bridge gaps to invent an outage duration', () => {
    const s = source([0, 10, 'blocked'], [10, 20, 'ephemeris_gap'], [20, 40, 'marginal']);
    expect(delayExplorer(s, { candidateStarts: { startMs: 0, endMs: 1 }, durationMs: 40 }).points[0])
      .toMatchObject({ status: 'incomplete', longestDarknessMs: null, knownDurationsMs: { clear: 0, marginal: 20, blocked: 10 } });
    const unknown = delayExplorer(source([0, 40, 'terrain_gap']), { candidateStarts: { startMs: 0, endMs: 1 }, durationMs: 40 }).points[0];
    expect(unknown).toMatchObject({ status: 'incomplete', sunFractionCautious: null, longestDarknessMs: null,
      coverage: { knownMs: 0, missingMs: 40, fraction: 0 }, knownDurationsMs: { clear: 0, marginal: 0, blocked: 0 } });
  });

  it('validates source once and makes no per-candidate visibility, geometry or two-body metric calls', () => {
    const partition = vi.spyOn(partitionModule, 'partitionIntervals');
    const compute = vi.spyOn(visibility, 'intervals'), synthetic = vi.spyOn(visibility, 'intervalsFromSky');
    const twoBody = vi.spyOn(metricModule, 'metrics');
    const r = delayExplorer(whole(), { candidateStarts: { startMs: 0, endMs: 81 }, durationMs: 10, stepMs: 1 });
    expect(r.points).toHaveLength(81); expect(partition).toHaveBeenCalledTimes(1);
    expect(compute).not.toHaveBeenCalled(); expect(synthetic).not.toHaveBeenCalled(); expect(twoBody).not.toHaveBeenCalled();
  });

  it('rejects undeclared holes, malformed source order and missing required extent', () => {
    for (const s of [source([0, 10, 'clear'], [20, 100, 'clear']), source([50, 100, 'clear'], [0, 50, 'blocked']),
      source([0, 50, 'clear'], [40, 100, 'terrain_gap']), source([1, 100, 'clear'])]) {
      expect(() => delayExplorer(s, { candidateStarts: { startMs: 0, endMs: 51 }, durationMs: 30, stepMs: 10 })).toThrow(RangeError);
    }
  });

  it.each([0, -1, NaN, Infinity, 0.5, Number.MAX_SAFE_INTEGER + 1, null])('rejects invalid candidate step %s', (step) => {
    expect(() => delayExplorer(whole(), { candidateStarts: { startMs: 0, endMs: 51 }, durationMs: 30, stepMs: step as number })).toThrow(RangeError);
  });

  it('rejects nonpositive/unsafe ranges, invalid duration, excessive iteration and Date overflow', () => {
    for (const candidateStarts of [{ startMs: 1, endMs: 1 }, { startMs: 2, endMs: 1 }, { startMs: 0.5, endMs: 50 },
      { startMs: NaN, endMs: 50 }, { startMs: -8e15, endMs: 8e15 }]) {
      expect(() => delayExplorer(whole(), { candidateStarts, durationMs: 10, stepMs: 1 })).toThrow(RangeError);
    }
    expect(() => delayExplorer(whole(), { candidateStarts: { startMs: 0, endMs: 50 }, durationMs: 0 })).toThrow(RangeError);
    expect(() => delayExplorer(whole(), { candidateStarts: { startMs: 0, endMs: SCORING_LIMITS.maxDelayCandidates + 1 }, durationMs: 1, stepMs: 1 })).toThrow('budget');
    expect(() => delayExplorer(constant('clear'), { candidateStarts: { startMs: 8640000000000000 - 1, endMs: 8640000000000000 }, durationMs: 2 })).toThrow(RangeError);
  });

  it('is deterministic and immutable, including source boundary metadata and returned coverage', () => {
    const s = deepFreeze(whole()), options = deepFreeze({ candidateStarts: { startMs: 5, endMs: 36 }, durationMs: 30, stepMs: 10 });
    const before = JSON.stringify({ s, options }), a = delayExplorer(s, options), b = delayExplorer(s, options);
    expect(a).toEqual(b); expect(JSON.stringify({ s, options })).toBe(before);
    a.candidateStarts.startMs = 99; a.points[0].coverage.ranges[0].startMs = 99;
    expect(options.candidateStarts.startMs).toBe(5); expect(s.intervals[0].startMs).toBe(0);
  });
});
