import type { BodyName, Interval, Scenario, VisState } from '../core/types';
import { mockClearanceDeg } from './curve';

/** MOCK stand-in for core/visibility.ts (T2.3). Same three-state rule, fake curve. */

const GRID_MS = 600_000; // 10 minutes (CONTRACTS section 6)
const TOL_MS = 1_000; // refine each boundary to 1 second

export function stateOf(clearanceDeg: number, marginDeg: number): VisState {
  if (clearanceDeg > marginDeg) return 'clear';
  if (clearanceDeg < -marginDeg) return 'blocked';
  return 'marginal';
}

/** Stand-in for `intervals(body, scenario, horizon, margin)`. Covers the window with no gaps. */
export function mockIntervals(body: BodyName, scenario: Scenario, marginDeg: number): Interval[] {
  const { siteId, startMs, durationMs } = scenario;
  const endMs = startMs + durationMs;
  const at = (t: number) => stateOf(mockClearanceDeg(body, siteId, t), marginDeg);
  const out: Interval[] = [];
  if (!(durationMs > 0)) return out;

  let segStart = startMs;
  let segState = at(startMs);
  const push = (end: number) => {
    out.push({ startMs: segStart, endMs: end, state: segState, startsBeforeWindow: false, endsAfterWindow: false });
  };

  for (let a = startMs; a < endMs; a += GRID_MS) {
    const b = Math.min(a + GRID_MS, endMs);
    let lo = a;
    // A grid step may hold more than one boundary; peel them off one at a time.
    while (at(b) !== segState) {
      let l = lo;
      let h = b;
      while (h - l > TOL_MS) {
        const m = (l + h) / 2;
        if (at(m) === segState) l = m;
        else h = m;
      }
      push(h);
      segStart = h;
      segState = at(h);
      lo = h;
    }
  }
  push(endMs);

  out[0].startsBeforeWindow = at(startMs - TOL_MS) === out[0].state;
  const last = out[out.length - 1];
  last.endsAfterWindow = at(endMs + TOL_MS) === last.state;
  return out;
}

export interface ClearanceSeries {
  tMs: Float64Array;
  clearanceDeg: Float32Array;
}

/** MOCK clearance samples for charts. Charts draw these; metrics never count them. */
export function mockClearanceSeries(body: BodyName, scenario: Scenario, stepMs: number): ClearanceSeries {
  const n = Math.max(2, Math.floor(scenario.durationMs / stepMs) + 1);
  const tMs = new Float64Array(n);
  const clearanceDeg = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = Math.min(scenario.startMs + i * stepMs, scenario.startMs + scenario.durationMs);
    tMs[i] = t;
    clearanceDeg[i] = mockClearanceDeg(body, scenario.siteId, t);
  }
  return { tMs, clearanceDeg };
}

/** Cut intervals down to [startMs, endMs). Used for overlap queries (Part 8, delay explorer). */
export function clipIntervals(intervals: Interval[], startMs: number, endMs: number): Interval[] {
  const out: Interval[] = [];
  for (const iv of intervals) {
    if (iv.endMs <= startMs || iv.startMs >= endMs) continue;
    out.push({
      startMs: Math.max(iv.startMs, startMs),
      endMs: Math.min(iv.endMs, endMs),
      state: iv.state,
      startsBeforeWindow: iv.startMs < startMs || iv.startsBeforeWindow,
      endsAfterWindow: iv.endMs > endMs || iv.endsAfterWindow,
    });
  }
  return out;
}

/**
 * The "both" row (Part 6): clear only where Sun and Earth are both clear, blocked
 * where either is blocked, marginal otherwise. Both lists must cover the same window.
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
    const state: VisState =
      a.state === 'blocked' || b.state === 'blocked' ? 'blocked' : a.state === 'clear' && b.state === 'clear' ? 'clear' : 'marginal';
    const last = out[out.length - 1];
    if (endMs > startMs) {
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
