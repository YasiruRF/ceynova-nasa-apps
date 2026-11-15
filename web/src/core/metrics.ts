/** Part06 metrics from validated T2.3 boundaries. No sampling, hidden denominators or gap filling. */
import { partitionIntervals, summarizeCoverage, type PartitionPiece } from './intervalPartition';
import type {
  BodyMetricsResult, CombinedMetricsResult, CoverageRange, Interval, IntervalsResult, MetricsResult, StateDurationsMs, VisState,
} from './types';

type Known = Extract<PartitionPiece, { kind: 'known' }>;
interface Pair extends CoverageRange { sun: VisState; earth: VisState; }
const durations = (): StateDurationsMs => ({ clear: 0, marginal: 0, blocked: 0 });
const isKnown = (p: PartitionPiece): p is Known => p.kind === 'known';

/** Accumulate adjacent satisfying runs; retain real times so an absent period cannot bridge a run. */
function runs<T extends CoverageRange>(pieces: T[], predicate: (p: T) => boolean) {
  let totalMs = 0, longestMs = 0, count = 0, runMs = 0;
  let previousEnd: number | null = null;
  for (const p of pieces) {
    if (predicate(p)) {
      if (previousEnd !== p.startMs || runMs === 0) { runMs = 0; count++; }
      const duration = p.endMs - p.startMs;
      runMs += duration; totalMs += duration; longestMs = Math.max(longestMs, runMs);
    } else runMs = 0;
    previousEnd = p.endMs;
  }
  return { totalMs, longestMs, count };
}

function body(pieces: PartitionPiece[], window: CoverageRange): BodyMetricsResult {
  const known = pieces.filter(isKnown), knownDurationsMs = durations();
  for (const p of known) knownDurationsMs[p.state] += p.endMs - p.startMs;
  const common = { coverage: summarizeCoverage(known, window), knownDurationsMs };
  if (pieces.some((p) => p.kind === 'gap')) return { ...common, status: 'incomplete', values: null };
  const cautious = runs(known, (p) => p.state === 'clear');
  const optimistic = runs(known, (p) => p.state !== 'blocked');
  const cautiousOutage = runs(known, (p) => p.state !== 'clear');
  const optimisticOutage = runs(known, (p) => p.state === 'blocked');
  const windowMs = window.endMs - window.startMs;
  return { ...common, status: 'complete', values: {
    visibleFraction: { cautious: cautious.totalMs / windowMs, optimistic: optimistic.totalMs / windowMs },
    longestVisibleMs: { cautious: cautious.longestMs, optimistic: optimistic.longestMs },
    longestOutageMs: { cautious: cautiousOutage.longestMs, optimistic: optimisticOutage.longestMs },
    outageCount: { cautious: cautiousOutage.count, optimistic: optimisticOutage.count },
  } };
}

function intersect(sun: Interval[], earth: Interval[]): Pair[] {
  const pairs: Pair[] = [];
  let i = 0, j = 0;
  while (i < sun.length && j < earth.length) {
    const s = sun[i], e = earth[j];
    const startMs = Math.max(s.startMs, e.startMs), endMs = Math.min(s.endMs, e.endMs);
    if (endMs > startMs) pairs.push({ startMs, endMs, sun: s.state, earth: e.state });
    if (s.endMs <= e.endMs) i++;
    if (e.endMs <= s.endMs) j++;
  }
  return pairs;
}

function combined(sun: PartitionPiece[], earth: PartitionPiece[], window: CoverageRange): CombinedMetricsResult {
  const pairs = intersect(sun.filter(isKnown), earth.filter(isKnown));
  const knownStatePairsMs = { clear: durations(), marginal: durations(), blocked: durations() };
  for (const p of pairs) knownStatePairsMs[p.sun][p.earth] += p.endMs - p.startMs;
  const common = { coverage: summarizeCoverage(pairs, window), knownStatePairsMs };
  if (sun.some((p) => p.kind === 'gap') || earth.some((p) => p.kind === 'gap')) return { ...common, status: 'incomplete', values: null };
  const bothCautious = runs(pairs, (p) => p.sun === 'clear' && p.earth === 'clear');
  const bothOptimistic = runs(pairs, (p) => p.sun !== 'blocked' && p.earth !== 'blocked');
  const neitherCautious = runs(pairs, (p) => p.sun !== 'clear' && p.earth !== 'clear');
  const neitherOptimistic = runs(pairs, (p) => p.sun === 'blocked' && p.earth === 'blocked');
  const windowMs = window.endMs - window.startMs;
  return { ...common, status: 'complete', values: {
    bothVisibleFraction: { cautious: bothCautious.totalMs / windowMs, optimistic: bothOptimistic.totalMs / windowMs },
    neitherVisibleFraction: { cautious: neitherCautious.totalMs / windowMs, optimistic: neitherOptimistic.totalMs / windowMs },
    longestBothVisibleMs: { cautious: bothCautious.longestMs, optimistic: bothOptimistic.longestMs },
    longestNeitherVisibleMs: { cautious: neitherCautious.longestMs, optimistic: neitherOptimistic.longestMs },
  } };
}

export function metrics(sun: IntervalsResult, earth: IntervalsResult, window: CoverageRange): MetricsResult {
  const s = partitionIntervals(sun, window), e = partitionIntervals(earth, window);
  return { window: { ...window }, windowMs: window.endMs - window.startMs,
    sun: body(s, window), earth: body(e, window), combined: combined(s, e, window) };
}

/** Cut intervals down to [startMs, endMs). Used for overlap queries (Part 8, delay explorer). */
export function clipIntervals(intervals: Interval[], startMs: number, endMs: number): Interval[] {
  const out: Interval[] = [];
  for (const iv of intervals) {
    if (iv.endMs <= startMs || iv.startMs >= endMs) continue;
    const clippedStart = iv.startMs < startMs;
    const clippedEnd = iv.endMs > endMs;
    out.push({
      ...iv,
      startMs: Math.max(iv.startMs, startMs),
      endMs: Math.min(iv.endMs, endMs),
      startsBeforeWindow: clippedStart || iv.startsBeforeWindow,
      endsAfterWindow: clippedEnd || iv.endsAfterWindow,
      ...(iv.startBoundary !== undefined && clippedStart ? { startBoundary: 'window' as const } : {}),
      ...(iv.endBoundary !== undefined && clippedEnd ? { endBoundary: 'window' as const } : {}),
    });
  }
  return out;
}

/** Clip both intervals and gaps to [startMs, endMs) so cached results stay a valid partition. */
export function clipIntervalsResult(result: IntervalsResult, startMs: number, endMs: number): IntervalsResult {
  const gaps = result.gaps
    .filter((g) => g.endMs > startMs && g.startMs < endMs)
    .map((g) => ({ ...g, startMs: Math.max(g.startMs, startMs), endMs: Math.min(g.endMs, endMs) }));
  return { intervals: clipIntervals(result.intervals, startMs, endMs), gaps };
}

/**
 * The "both" row (Part 6): clear only where Sun and Earth are both clear, blocked where
 * either is blocked, marginal otherwise. Time where either body has no data is left out.
 */
export function bothIntervals(sun: Interval[], earth: Interval[]): Interval[] {
  const out: Interval[] = [];
  let i = 0;
  let j = 0;
  while (i < sun.length && j < earth.length) {
    const a = sun[i];
    const b = earth[j];
    const startMs = Math.max(a.startMs, b.startMs);
    const endMs = Math.min(a.endMs, b.endMs);
    if (endMs > startMs) {
      const state: VisState =
        a.state === 'blocked' || b.state === 'blocked' ? 'blocked' : a.state === 'clear' && b.state === 'clear' ? 'clear' : 'marginal';
      const last = out[out.length - 1];
      if (last && last.state === state && last.endMs === startMs) last.endMs = endMs;
      else out.push({ startMs, endMs, state, startsBeforeWindow: false, endsAfterWindow: false });
    }
    if (a.endMs <= b.endMs) i++;
    if (b.endMs <= a.endMs) j++;
  }
  if (out.length) {
    out[0].startsBeforeWindow = sun[0].startsBeforeWindow && earth[0].startsBeforeWindow;
    out[out.length - 1].endsAfterWindow = sun[sun.length - 1].endsAfterWindow && earth[earth.length - 1].endsAfterWindow;
  }
  return out;
}
