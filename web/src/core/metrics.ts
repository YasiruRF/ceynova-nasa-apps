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
