/** Shared T2.4 input validation. Never repair undeclared holes into states or gaps. */
import type { CoverageRange, CoverageSummary, DataGap, Interval, IntervalsResult } from './types';

export type PartitionPiece =
  | (Interval & { kind: 'known' })
  | (DataGap & { kind: 'gap' });

function requireInput(ok: boolean, message: string): asserts ok {
  if (!ok) throw new RangeError(message);
}

export function validateWindow(window: CoverageRange): void {
  requireInput(window !== null && typeof window === 'object'
    && Number.isFinite(window.startMs) && Number.isFinite(window.endMs)
    && window.endMs > window.startMs && Number.isFinite(window.endMs - window.startMs)
    && Number.isFinite(new Date(window.startMs).getTime()) && Number.isFinite(new Date(window.endMs).getTime()),
  'window requires finite UTC timestamps with startMs < endMs');
}

/** Validate the entire source partition, then return fresh pieces clipped to a covered subwindow. */
export function partitionIntervals(result: IntervalsResult, window: CoverageRange): PartitionPiece[] {
  validateWindow(window);
  requireInput(result !== null && typeof result === 'object' && Array.isArray(result.intervals)
    && Array.isArray(result.gaps), 'complete IntervalsResult with intervals and gaps is required');
  const boundaries = ['window', 'transition', 'data_gap'];
  for (const list of [result.intervals, result.gaps]) {
    list.forEach((p, i) => {
      validateWindow(p);
      requireInput(i === 0 || p.startMs >= list[i - 1].endMs, 'entries must be ordered and nonoverlapping');
    });
  }
  for (const p of result.intervals) {
    requireInput(['clear', 'marginal', 'blocked'].includes(p.state), 'invalid visibility state');
    requireInput(typeof p.startsBeforeWindow === 'boolean' && typeof p.endsAfterWindow === 'boolean', 'invalid interval clipping flags');
    requireInput((p.startBoundary === undefined || boundaries.includes(p.startBoundary))
      && (p.endBoundary === undefined || boundaries.includes(p.endBoundary)), 'invalid interval boundary');
  }
  for (const p of result.gaps) requireInput(p.reason === 'terrain_gap' || p.reason === 'ephemeris_gap', 'invalid gap reason');

  // Two already-ordered streams; no sorting/normalizing away malformed source data.
  const all: PartitionPiece[] = [];
  let i = 0, j = 0;
  while (i < result.intervals.length || j < result.gaps.length) {
    const iv = result.intervals[i], gap = result.gaps[j];
    if (iv && (!gap || iv.startMs <= gap.startMs)) { all.push({ ...iv, kind: 'known' }); i++; }
    else { all.push({ ...gap, kind: 'gap' }); j++; }
  }
  requireInput(all.length > 0 && all[0].startMs <= window.startMs && all[all.length - 1].endMs >= window.endMs,
    'partition does not cover the requested window');
  all.forEach((p, k) => {
    requireInput(k === 0 || p.startMs === all[k - 1].endMs, 'intervals and gaps must partition their source window without holes or overlaps');
    if (p.kind !== 'known') return;
    requireInput(!p.startsBeforeWindow || k === 0, 'window-start clipping flag on an internal interval');
    requireInput(!p.endsAfterWindow || k === all.length - 1, 'window-end clipping flag on an internal interval');
    if (p.startBoundary !== undefined) requireInput((p.startBoundary === 'window') === p.startsBeforeWindow, 'start boundary contradicts clipping flag');
    if (p.endBoundary !== undefined) requireInput((p.endBoundary === 'window') === p.endsAfterWindow, 'end boundary contradicts clipping flag');
    // Optional compatibility fields may be absent, but explicit internal boundaries must agree with the partition.
    if (k > 0 && p.startBoundary !== undefined) requireInput(p.startBoundary === (all[k - 1].kind === 'gap' ? 'data_gap' : 'transition'), 'inconsistent start boundary');
    if (k + 1 < all.length && p.endBoundary !== undefined) requireInput(p.endBoundary === (all[k + 1].kind === 'gap' ? 'data_gap' : 'transition'), 'inconsistent end boundary');
  });
  return all.filter((p) => p.endMs > window.startMs && p.startMs < window.endMs).map((p) => {
    const startMs = Math.max(p.startMs, window.startMs), endMs = Math.min(p.endMs, window.endMs);
    if (p.kind === 'gap') return { ...p, startMs, endMs };
    return { ...p, startMs, endMs,
      ...(p.startMs < startMs ? { startBoundary: 'window' as const, startsBeforeWindow: true } : {}),
      ...(p.endMs > endMs ? { endBoundary: 'window' as const, endsAfterWindow: true } : {}),
    };
  });
}

/** Known periods may touch across state boundaries; they must arrive ordered and disjoint. */
export function summarizeCoverage(known: CoverageRange[], window: CoverageRange): CoverageSummary {
  const ranges: CoverageRange[] = [];
  for (const p of known) {
    const last = ranges[ranges.length - 1];
    if (last && last.endMs === p.startMs) last.endMs = p.endMs;
    else ranges.push({ startMs: p.startMs, endMs: p.endMs });
  }
  const knownMs = ranges.reduce((total, p) => total + (p.endMs - p.startMs), 0);
  const windowMs = window.endMs - window.startMs;
  return { ranges, knownMs, missingMs: windowMs - knownMs, fraction: knownMs / windowMs };
}
