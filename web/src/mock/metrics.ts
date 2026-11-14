import type { Interval, VisState } from '../core/types';
import type { BodyMetrics, Metrics } from './types';

/**
 * MOCK stand-in for core/metrics.ts (T2.4). The arithmetic follows Part 6 and
 * both ends of every range come from the same intervals; only the intervals
 * fed in are fake.
 */

type Pred = (s: VisState) => boolean;
const isClear: Pred = (s) => s === 'clear';
const notBlocked: Pred = (s) => s !== 'blocked';
const notClear: Pred = (s) => s !== 'clear';
const isBlocked: Pred = (s) => s === 'blocked';

/** Durations of each unbroken run of intervals that satisfy `pred`. */
function runs(intervals: Interval[], pred: Pred): number[] {
  const out: number[] = [];
  let acc = 0;
  for (const iv of intervals) {
    if (pred(iv.state)) acc += iv.endMs - iv.startMs;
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

function bodyMetrics(intervals: Interval[], windowMs: number): BodyMetrics {
  const clear = runs(intervals, isClear);
  const visible = runs(intervals, notBlocked);
  const outageWide = runs(intervals, notClear);
  const outageNarrow = runs(intervals, isBlocked);
  return {
    visibleFraction: { cautious: sum(clear) / windowMs, optimistic: sum(visible) / windowMs },
    longestVisibleMs: { cautious: max(clear), optimistic: max(visible) },
    longestOutageMs: { cautious: max(outageWide), optimistic: max(outageNarrow) },
    outageCount: { cautious: outageWide.length, optimistic: outageNarrow.length },
  };
}

interface Pair {
  ms: number;
  sun: VisState;
  earth: VisState;
}

/** Sweep both interval lists into segments that carry both states. */
function pairs(sun: Interval[], earth: Interval[]): Pair[] {
  const out: Pair[] = [];
  let i = 0;
  let j = 0;
  while (i < sun.length && j < earth.length) {
    const s = sun[i];
    const e = earth[j];
    const start = Math.max(s.startMs, e.startMs);
    const end = Math.min(s.endMs, e.endMs);
    if (end > start) out.push({ ms: end - start, sun: s.state, earth: e.state });
    if (s.endMs <= e.endMs) i++;
    if (e.endMs <= s.endMs) j++;
  }
  return out;
}

function pairRuns(ps: Pair[], pred: (p: Pair) => boolean): number[] {
  const out: number[] = [];
  let acc = 0;
  for (const p of ps) {
    if (pred(p)) acc += p.ms;
    else if (acc > 0) {
      out.push(acc);
      acc = 0;
    }
  }
  if (acc > 0) out.push(acc);
  return out;
}

/** Stand-in for `metrics(intervalsSun, intervalsEarth, windowMs)`. */
export function mockMetrics(intervalsSun: Interval[], intervalsEarth: Interval[], windowMs: number): Metrics {
  const ps = pairs(intervalsSun, intervalsEarth);
  const bothSure = pairRuns(ps, (p) => isClear(p.sun) && isClear(p.earth));
  const bothMaybe = pairRuns(ps, (p) => notBlocked(p.sun) && notBlocked(p.earth));
  const neitherWide = pairRuns(ps, (p) => notClear(p.sun) && notClear(p.earth));
  const neitherNarrow = pairRuns(ps, (p) => isBlocked(p.sun) && isBlocked(p.earth));
  return {
    windowMs,
    sun: bodyMetrics(intervalsSun, windowMs),
    earth: bodyMetrics(intervalsEarth, windowMs),
    bothFraction: { cautious: sum(bothSure) / windowMs, optimistic: sum(bothMaybe) / windowMs },
    neitherFraction: { cautious: sum(neitherWide) / windowMs, optimistic: sum(neitherNarrow) / windowMs },
    longestBothMs: { cautious: max(bothSure), optimistic: max(bothMaybe) },
    longestNeitherMs: { cautious: max(neitherWide), optimistic: max(neitherNarrow) },
  };
}
