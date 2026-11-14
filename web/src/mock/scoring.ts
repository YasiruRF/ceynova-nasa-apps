import type { LanderClass } from '../core/types';
import { mockMetrics } from './metrics';
import type { ConstraintCheck, Constraints, DelayPoint, Metrics, MissionProfile, Outcome } from './types';
import { clipIntervals, mockIntervals } from './visibility';

/** MOCK stand-in for core/scoring.ts (T2.6). The rule is Part 8; the inputs are fake. */

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/**
 * Part 8 starting profiles. The numbers are arbitrary examples, not mission
 * requirements, and the UI must label each one "example profile".
 */
export const EXAMPLE_PROFILES: MissionProfile[] = [
  { id: 'short-sortie', name: 'Short sortie', durationMs: 3 * DAY_MS, example: true,
    constraints: { minSunFraction: 0.8, maxEarthBlackoutMs: 6 * HOUR_MS } },
  { id: 'long-duration', name: 'Long duration', durationMs: 28 * DAY_MS, example: true,
    constraints: { minSunFraction: 0.5, maxDarknessMs: 120 * HOUR_MS } },
  { id: 'comms-critical', name: 'Comms-critical', durationMs: 14 * DAY_MS, example: true,
    constraints: { maxEarthBlackoutMs: 12 * HOUR_MS, minBothFraction: 0.4 } },
  { id: 'survive-the-night', name: 'Survive the night', durationMs: 14 * DAY_MS, example: true,
    constraints: { maxDarknessMs: 48 * HOUR_MS } },
];

/** One row per set constraint, judged at the cautious and the optimistic end (Part 8). */
export function mockConstraintChecks(constraints: Constraints, m: Metrics): ConstraintCheck[] {
  const out: ConstraintCheck[] = [];
  const atLeast = (key: ConstraintCheck['key'], limit: number | undefined, value: ConstraintCheck['value']) => {
    if (limit === undefined) return;
    out.push({ key, limit, value, passCautious: value.cautious >= limit, passOptimistic: value.optimistic >= limit });
  };
  const atMost = (key: ConstraintCheck['key'], limit: number | undefined, value: ConstraintCheck['value']) => {
    if (limit === undefined) return;
    out.push({ key, limit, value, passCautious: value.cautious <= limit, passOptimistic: value.optimistic <= limit });
  };
  atLeast('minSunFraction', constraints.minSunFraction, m.sun.visibleFraction);
  atMost('maxDarknessMs', constraints.maxDarknessMs, m.sun.longestOutageMs);
  atMost('maxEarthBlackoutMs', constraints.maxEarthBlackoutMs, m.earth.longestOutageMs);
  atLeast('minBothFraction', constraints.minBothFraction, m.bothFraction);
  return out;
}

/** Stand-in for `evaluate(profile, metrics)`. */
export function mockEvaluate(profile: Pick<MissionProfile, 'constraints'>, m: Metrics): Outcome {
  const checks = mockConstraintChecks(profile.constraints, m);
  if (checks.every((c) => c.passCautious)) return 'Confirmed';
  if (checks.every((c) => c.passOptimistic)) return 'Possible';
  return 'Fail';
}

/**
 * Stand-in for `delayExplorer(site, startRangeMs, durationMs)`. Intervals are
 * computed once over the whole range; each candidate start is an overlap query.
 */
export function mockDelayExplorer(
  site: { siteId: string; landerClass: LanderClass; marginDeg: number },
  startRangeMs: [number, number],
  durationMs: number,
  stepMs: number = DAY_MS,
): DelayPoint[] {
  const [from, to] = startRangeMs;
  const whole = mockIntervals(
    'sun',
    { siteId: site.siteId, landerClass: site.landerClass, startMs: from, durationMs: to - from + durationMs },
    site.marginDeg,
  );
  const out: DelayPoint[] = [];
  for (let startMs = from; startMs <= to; startMs += stepMs) {
    const sun = clipIntervals(whole, startMs, startMs + durationMs);
    const m = mockMetrics(sun, [], durationMs);
    out.push({
      startMs,
      sunFractionCautious: m.sun.visibleFraction.cautious,
      longestDarknessMs: m.sun.longestOutageMs.cautious,
    });
  }
  return out;
}
