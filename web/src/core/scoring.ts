/** Selected Part08 constraints only; outcomes do not assert landing safety or delivered power. */
import { SCORING_LIMITS } from './config';
import { partitionIntervals, summarizeCoverage, validateWindow, type PartitionPiece } from './intervalPartition';
import type { CoverageRange, CoverageSummary, IntervalsResult, MetricsResult } from './types';
import type {
  ConstraintCheck, ConstraintKey, ConstraintProfile, Constraints, DelayExplorerOptions, DelayExplorerResult, DelayPoint, EvaluationResult,
} from './scoringTypes';
export { EXAMPLE_CHALLENGES, EXAMPLE_PROFILES } from './missionProfiles';

const SPECS = {
  minSunFraction: { section: 'sun', metric: 'visibleFraction', comparison: 'minimum', unit: 'fraction' },
  maxDarknessMs: { section: 'sun', metric: 'longestOutageMs', comparison: 'maximum', unit: 'ms' },
  maxEarthBlackoutMs: { section: 'earth', metric: 'longestOutageMs', comparison: 'maximum', unit: 'ms' },
  minBothFraction: { section: 'combined', metric: 'bothVisibleFraction', comparison: 'minimum', unit: 'fraction' },
} as const;
const KEYS = Object.keys(SPECS) as ConstraintKey[];

function requireInput(ok: boolean, message: string): asserts ok {
  if (!ok) throw new RangeError(message);
}
function record(value: unknown, label: string): Record<string, unknown> {
  requireInput(value !== null && typeof value === 'object' && !Array.isArray(value), `${label} must be an object`);
  return value as Record<string, unknown>;
}
function duration(value: unknown): number {
  requireInput(typeof value === 'number' && Number.isSafeInteger(value) && value > 0
    && value <= SCORING_LIMITS.maxMissionDurationMs, 'mission duration must be positive integer milliseconds, at most 365 days');
  return value;
}
function resultWindow(result: MetricsResult): CoverageRange {
  record(result, 'metrics');
  validateWindow(result.window);
  const ms = duration(result.windowMs);
  requireInput(result.window.endMs - result.window.startMs === ms, 'metrics windowMs does not match its window');
  return { ...result.window };
}
function activeConstraints(constraints: Readonly<Constraints>): Array<{ key: ConstraintKey; limit: number }> {
  record(constraints, 'constraints');
  const prototype = Object.getPrototypeOf(constraints);
  requireInput(prototype === Object.prototype || prototype === null, 'constraints must be a plain record');
  for (const key of Reflect.ownKeys(constraints)) {
    requireInput(typeof key === 'string' && KEYS.includes(key as ConstraintKey), 'unsupported constraint key');
  }
  const active: Array<{ key: ConstraintKey; limit: number }> = [];
  for (const key of KEYS) {
    if (!Object.hasOwn(constraints, key) || constraints[key] === undefined) continue;
    const limit = constraints[key]!;
    requireInput(typeof limit === 'number' && Number.isFinite(limit) && limit >= 0, `${key} needs a finite nonnegative limit`);
    if (SPECS[key].unit === 'fraction') requireInput(limit <= 1, `${key} must be in [0,1]`);
    active.push({ key, limit });
  }
  requireInput(active.length > 0, 'at least one active constraint is required');
  return active;
}

/** Validate selected section coverage; return an independent, canonical copy. */
function coverageSummary(value: unknown, window: CoverageRange): CoverageSummary {
  const coverage = record(value, 'coverage');
  requireInput(Array.isArray(coverage.ranges), 'coverage ranges are required');
  const ranges: CoverageRange[] = [];
  for (const item of coverage.ranges) {
    const p = record(item, 'coverage range');
    const range = { startMs: p.startMs as number, endMs: p.endMs as number };
    validateWindow(range);
    requireInput(range.startMs >= window.startMs && range.endMs <= window.endMs
      && (!ranges.length || range.startMs >= ranges[ranges.length - 1].endMs), 'invalid coverage ranges');
    ranges.push(range);
  }
  const expected = summarizeCoverage(ranges, window);
  requireInput(coverage.knownMs === expected.knownMs && coverage.missingMs === expected.missingMs
    && coverage.fraction === expected.fraction, 'coverage totals must match the full requested window');
  return expected;
}

export function constraintChecks(constraints: Readonly<Constraints>, result: MetricsResult): ConstraintCheck[] {
  const active = activeConstraints(constraints), window = resultWindow(result);
  return active.map(({ key, limit }): ConstraintCheck => {
    const spec = SPECS[key];
    // Only active sections and the selected metric are required. No read of unrelated body values.
    const section = record(result[spec.section], `${spec.section} metric section`);
    requireInput(section.status === 'complete' || section.status === 'incomplete', 'invalid metric section status');
    const coverage = coverageSummary(section.coverage, window);
    const base = { key, limit, comparison: spec.comparison, unit: spec.unit, section: spec.section, coverage };
    if (section.status === 'incomplete') {
      requireInput(section.values === null && coverage.missingMs > 0, 'incomplete metric section must have null values and missing coverage');
      return { ...base, status: 'incomplete', value: null, pass: null, headroom: null, reason: 'metric_unavailable' };
    }
    requireInput(coverage.missingMs === 0, 'complete metric section cannot have missing coverage');
    const values = record(section.values, 'complete metric values');
    const pair = record(values[spec.metric], spec.metric);
    const c = pair.cautious, o = pair.optimistic;
    const upper = spec.unit === 'fraction' ? 1 : result.windowMs;
    requireInput(typeof c === 'number' && Number.isFinite(c) && c >= 0 && c <= upper
      && typeof o === 'number' && Number.isFinite(o) && o >= 0 && o <= upper, 'invalid active metric values');
    const minimum = spec.comparison === 'minimum';
    requireInput(minimum ? c <= o : c >= o, 'active metric interpretations are reversed');
    return { ...base, status: 'complete', value: { cautious: c, optimistic: o },
      pass: { cautious: minimum ? c >= limit : c <= limit, optimistic: minimum ? o >= limit : o <= limit },
      headroom: { cautious: minimum ? c - limit : limit - c, optimistic: minimum ? o - limit : limit - o } };
  });
}

export function evaluate(profile: ConstraintProfile, result: MetricsResult): EvaluationResult {
  record(profile, 'profile');
  const durationMs = duration(profile.durationMs), window = resultWindow(result);
  requireInput(durationMs === result.windowMs, 'profile duration must match the metrics window');
  const checks = constraintChecks(profile.constraints, result);
  const common = { window, durationMs, checks };
  if (checks.some((c) => c.status === 'incomplete')) return { ...common, status: 'incomplete', outcome: null };
  const cautious = checks.every((c) => c.status === 'complete' && c.pass.cautious);
  const optimistic = checks.every((c) => c.status === 'complete' && c.pass.optimistic);
  return { ...common, status: 'complete', outcome: cautious ? 'Confirmed' : optimistic ? 'Possible' : 'Fail' };
}

function delayPoint(pieces: PartitionPiece[], window: CoverageRange): DelayPoint {
  const known = pieces.filter((p) => p.kind === 'known');
  const coverage = summarizeCoverage(known, window);
  const knownDurationsMs = { clear: 0, marginal: 0, blocked: 0 };
  let outageMs = 0, longestMs = 0;
  let previousEnd: number | null = null;
  for (const p of pieces) {
    if (p.kind === 'gap') { outageMs = 0; previousEnd = p.endMs; continue; }
    knownDurationsMs[p.state] += p.endMs - p.startMs;
    if (p.state === 'clear') outageMs = 0;
    else {
      if (previousEnd !== p.startMs) outageMs = 0;
      outageMs += p.endMs - p.startMs; longestMs = Math.max(longestMs, outageMs);
    }
    previousEnd = p.endMs;
  }
  const common = { startMs: window.startMs, endMs: window.endMs, coverage, knownDurationsMs };
  if (pieces.some((p) => p.kind === 'gap')) return { ...common, status: 'incomplete', sunFractionCautious: null, longestDarknessMs: null };
  return { ...common, status: 'complete', sunFractionCautious: knownDurationsMs.clear / (window.endMs - window.startMs), longestDarknessMs: longestMs };
}

/** Clip precomputed Sun boundaries, never recompute geometry or fabricate Earth classifications. */
export function delayExplorer(sun: IntervalsResult, options: DelayExplorerOptions): DelayExplorerResult {
  record(options, 'delay options');
  validateWindow(options.candidateStarts);
  const { startMs: from, endMs: to } = options.candidateStarts;
  requireInput(Number.isSafeInteger(from) && Number.isSafeInteger(to) && Number.isSafeInteger(to - from), 'candidate range must use safe integer milliseconds');
  const durationMs = duration(options.durationMs);
  const stepMs = options.stepMs === undefined ? SCORING_LIMITS.defaultCandidateStepMs : options.stepMs;
  requireInput(Number.isSafeInteger(stepMs) && stepMs > 0, 'candidate step must be positive safe integer milliseconds');
  // Integer division preserves the exclusive end even near the limits of timestamp precision.
  const count = Number((BigInt(to - from) - 1n) / BigInt(stepMs) + 1n);
  requireInput(Number.isSafeInteger(count) && count > 0 && count <= SCORING_LIMITS.maxDelayCandidates, 'candidate count exceeds the numerical budget; increase stepMs');
  const lastOffset = (count - 1) * stepMs, lastStart = from + lastOffset, end = lastStart + durationMs;
  requireInput(Number.isSafeInteger(lastOffset) && Number.isSafeInteger(lastStart) && lastStart < to
    && Number.isSafeInteger(end) && end > lastStart, 'unrepresentable candidate mission window');
  const observationWindow = { startMs: from, endMs: end };
  // Validates the whole source exactly once, including inter-mission periods and declared gaps.
  const pieces = partitionIntervals(sun, observationWindow);
  const points: DelayPoint[] = [];
  let first = 0;
  for (let i = 0; i < count; i++) {
    const startMs = from + i * stepMs, endMs = startMs + durationMs;
    const window = { startMs, endMs };
    while (first < pieces.length && pieces[first].endMs <= startMs) first++;
    const overlap: PartitionPiece[] = [];
    for (let j = first; j < pieces.length && pieces[j].startMs < endMs; j++) {
      const p = pieces[j];
      overlap.push({ ...p, startMs: Math.max(startMs, p.startMs), endMs: Math.min(endMs, p.endMs) });
    }
    points.push(delayPoint(overlap, window));
  }
  return { candidateStarts: { ...options.candidateStarts }, durationMs, stepMs, observationWindow, points };
}

/** Stars for a challenge result: Confirmed 2, Possible 1, Fail or incomplete 0. */
export const starsFor = (o: EvaluationResult['outcome']): 0 | 1 | 2 =>
  (o === 'Confirmed' ? 2 : o === 'Possible' ? 1 : 0);
