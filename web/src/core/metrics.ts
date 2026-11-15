/**
 * Part 6 metrics (T2.4). Pure arithmetic on the interval boundaries from core/visibility.ts:
 * no sampling, and both ends of every range come from the same intervals.
 *
 * Time with no data (a terrain or ephemeris gap) is treated like marginal: it is not
 * counted as visible at the cautious end and not counted as an outage at the optimistic
 * end. Each body reports it as `unknownMs` so the UI can say data is missing.
 */
import type { BodyMetrics, CoverageRange, Interval, Metrics, VisState } from './types';

type S = VisState | 'unknown';
interface Seg { startMs: number; endMs: number; state: S; }
const isClear = (s: S) => s === 'clear';
const notBlocked = (s: S) => s !== 'blocked';
const notClear = (s: S) => s !== 'clear';
const isBlocked = (s: S) => s === 'blocked';

/** Clip to the window and fill every hole with an `unknown` segment, so the list partitions the window. */
function partition(intervals: Interval[], w: CoverageRange): Seg[] {
  const out: Seg[] = [];
  let cursor = w.startMs;
  for (const iv of intervals) {
    const startMs = Math.max(iv.startMs, w.startMs);
    const endMs = Math.min(iv.endMs, w.endMs);
    if (endMs <= startMs) continue;
    if (startMs < cursor) throw new RangeError('intervals must be sorted and must not overlap');
    if (startMs > cursor) out.push({ startMs: cursor, endMs: startMs, state: 'unknown' });
    out.push({ startMs, endMs, state: iv.state });
    cursor = endMs;
  }
  if (cursor < w.endMs) out.push({ startMs: cursor, endMs: w.endMs, state: 'unknown' });
  return out;
}

/** Durations of each unbroken run of segments that satisfy `pred`. */
function runs<T extends { startMs: number; endMs: number }>(segs: T[], pred: (s: T) => boolean): number[] {
  const out: number[] = [];
  let acc = 0;
  for (const s of segs) {
    if (pred(s)) acc += s.endMs - s.startMs;
    else if (acc > 0) {
      out.push(acc);
      acc = 0;
    }
  }
  if (acc > 0) out.push(acc);
  return out;
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const max = (xs: number[]) => xs.reduce((a, b) => Math.max(a, b), 0);

function bodyMetrics(segs: Seg[], windowMs: number): BodyMetrics {
  const clear = runs(segs, (s) => isClear(s.state));
  const visible = runs(segs, (s) => notBlocked(s.state));
  const outageWide = runs(segs, (s) => notClear(s.state));
  const outageNarrow = runs(segs, (s) => isBlocked(s.state));
  return {
    visibleFraction: { cautious: sum(clear) / windowMs, optimistic: sum(visible) / windowMs },
    longestVisibleMs: { cautious: max(clear), optimistic: max(visible) },
    longestOutageMs: { cautious: max(outageWide), optimistic: max(outageNarrow) },
    outageCount: { cautious: outageWide.length, optimistic: outageNarrow.length },
    unknownMs: sum(runs(segs, (s) => s.state === 'unknown')),
  };
}

interface Pair { startMs: number; endMs: number; sun: S; earth: S; }

/** Sweep both partitions into segments that carry both states. */
function pairs(sun: Seg[], earth: Seg[]): Pair[] {
  const out: Pair[] = [];
  let i = 0;
  let j = 0;
  while (i < sun.length && j < earth.length) {
    const s = sun[i];
    const e = earth[j];
    const startMs = Math.max(s.startMs, e.startMs);
    const endMs = Math.min(s.endMs, e.endMs);
    if (endMs > startMs) out.push({ startMs, endMs, sun: s.state, earth: e.state });
    if (s.endMs <= e.endMs) i++;
    if (e.endMs <= s.endMs) j++;
  }
  return out;
}

/** The Part 6 set as `{cautious, optimistic}` ranges over the half-open window. */
export function metrics(intervalsSun: Interval[], intervalsEarth: Interval[], window: CoverageRange): Metrics {
  const windowMs = window.endMs - window.startMs;
  if (!(windowMs > 0)) throw new RangeError('window must have a positive duration');
  const sun = partition(intervalsSun, window);
  const earth = partition(intervalsEarth, window);
  const ps = pairs(sun, earth);
  const bothSure = runs(ps, (p) => isClear(p.sun) && isClear(p.earth));
  const bothMaybe = runs(ps, (p) => notBlocked(p.sun) && notBlocked(p.earth));
  const neitherWide = runs(ps, (p) => notClear(p.sun) && notClear(p.earth));
  const neitherNarrow = runs(ps, (p) => isBlocked(p.sun) && isBlocked(p.earth));
  return {
    windowMs,
    sun: bodyMetrics(sun, windowMs),
    earth: bodyMetrics(earth, windowMs),
    bothFraction: { cautious: sum(bothSure) / windowMs, optimistic: sum(bothMaybe) / windowMs },
    neitherFraction: { cautious: sum(neitherWide) / windowMs, optimistic: sum(neitherNarrow) / windowMs },
    longestBothMs: { cautious: max(bothSure), optimistic: max(bothMaybe) },
    longestNeitherMs: { cautious: max(neitherWide), optimistic: max(neitherNarrow) },
  };
}

/** Cut intervals down to [startMs, endMs). Used for overlap queries (Part 8, delay explorer). */
export function clipIntervals(intervals: Interval[], startMs: number, endMs: number): Interval[] {
  const out: Interval[] = [];
  for (const iv of intervals) {
    if (iv.endMs <= startMs || iv.startMs >= endMs) continue;
    out.push({
      ...iv,
      startMs: Math.max(iv.startMs, startMs),
      endMs: Math.min(iv.endMs, endMs),
      startsBeforeWindow: iv.startMs < startMs || iv.startsBeforeWindow,
      endsAfterWindow: iv.endMs > endMs || iv.endsAfterWindow,
    });
  }
  return out;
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
