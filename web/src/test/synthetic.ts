/**
 * TEST FIXTURE ONLY. A synthetic, deterministic clearance curve and the intervals cut from it,
 * so chart and panel tests have plausible input without ephemeris files or a worker. It is
 * not NASA data, is never imported by app code, and is what remains of the T3.0 mock layer.
 * The names keep their `mock` prefix so no test can mistake them for computed values.
 */
import { eventsFromIntervals } from '../core/events';
import { bothIntervals, metrics } from '../core/metrics';
import { delayExplorer, evaluate, EXAMPLE_PROFILES } from '../core/scoring';
import { MARGIN_DEG } from '../core/config';
import type { BodyName, Interval, IntervalsResult, LanderClass, MetricsResult, Scenario, Tier, VisState } from '../core/types';
import type { ScenarioResult } from '../data/science';

export { EXAMPLE_PROFILES, bothIntervals };
export const mockNextEvents = (intervalsList: Interval[], fromMs: number, searchLimitMs: number, marginDeg = 0.25) =>
  eventsFromIntervals({ intervals: intervalsList, gaps: [] }, fromMs, fromMs + searchLimitMs, marginDeg);
export const mockEvaluate = evaluate;

const DAY_MS = 86_400_000;
/** Rhythm of the fake curves, in days. Chosen to look plausible; not a NASA value. */
const SUN_PERIOD_D = 29.53;
const EARTH_PERIOD_D = 27.3;

/** Deterministic 0..1 value from a string (FNV-1a), so a site always looks the same. */
export function seed01(key: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) / 0x1_0000_0000;
}

const TAU = Math.PI * 2;

export function mockClearanceDeg(body: BodyName, siteId: string, tMs: number): number {
  const a = seed01(`${siteId}:${body}:a`);
  const b = seed01(`${siteId}:${body}:b`);
  const c = seed01(`${siteId}:${body}:c`);
  const d = tMs / DAY_MS;
  if (body === 'sun') {
    const amp = 1.5 + a * 6;
    const offset = (b - 0.4) * 3;
    return (
      offset +
      amp * Math.sin((TAU * d) / SUN_PERIOD_D + TAU * c) +
      0.35 * Math.sin((TAU * d) / 3.1 + TAU * a)
    );
  }
  const amp = 2 + a * 4;
  const offset = (b - 0.35) * 6;
  return (
    offset +
    amp * Math.sin((TAU * d) / EARTH_PERIOD_D + TAU * c) +
    0.25 * Math.sin((TAU * d) / 4.3 + TAU * b)
  );
}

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

/** Real Part 6 arithmetic on synthetic intervals that start at the window start. */
export function mockMetrics(sun: Interval[], earth: Interval[], windowMs: number): MetricsResult {
  const startMs = (sun[0] ?? earth[0]).startMs;
  return metrics({ intervals: sun, gaps: [] }, { intervals: earth, gaps: [] }, { startMs, endMs: startMs + windowMs });
}

export function mockScenarioResult(scenario: Scenario, tier: Tier): ScenarioResult {
  const marginDeg = MARGIN_DEG[tier];
  const sun = mockIntervals('sun', scenario, marginDeg);
  const earth = mockIntervals('earth', scenario, marginDeg);
  const sunResult: IntervalsResult = { intervals: sun, gaps: [] };
  const earthResult: IntervalsResult = { intervals: earth, gaps: [] };
  return { scenario, tier, marginDeg, sun, earth, sunResult, earthResult, both: bothIntervals(sun, earth), metrics: mockMetrics(sun, earth, scenario.durationMs) };
}

/** Stand-in for the science store: answers at once from the synthetic curve. */
export const mockScience = { scenario: (s: Scenario) => mockScenarioResult(s, 'terrain_20m') };

export function mockDelayExplorer(
  site: { siteId: string; landerClass: LanderClass; marginDeg: number },
  startRangeMs: [number, number], durationMs: number, stepMs: number,
) {
  const [from, to] = startRangeMs;
  const whole = mockIntervals('sun', { siteId: site.siteId, landerClass: site.landerClass, startMs: from, durationMs: to - from + durationMs }, site.marginDeg);
  return delayExplorer({ intervals: whole, gaps: [] }, { candidateStarts: { startMs: from, endMs: to + stepMs }, durationMs, stepMs }).points;
}
