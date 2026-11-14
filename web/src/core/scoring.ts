/** Constraints, example mission profiles and outcomes (T2.6, Part 8). Uses Part 6 metrics only. */
import { clipIntervals, metrics } from './metrics';
import type { ConstraintCheck, Constraints, DelayPoint, Interval, Metrics, MissionProfile, Outcome } from './types';

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/**
 * Part 8 starting profiles. The numbers are arbitrary examples (assumption), not mission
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
export function constraintChecks(constraints: Constraints, m: Metrics): ConstraintCheck[] {
  const out: ConstraintCheck[] = [];
  const add = (key: ConstraintCheck['key'], limit: number | undefined, value: ConstraintCheck['value'], atLeast: boolean) => {
    if (limit === undefined) return;
    const pass = (v: number) => (atLeast ? v >= limit : v <= limit);
    out.push({ key, limit, value, passCautious: pass(value.cautious), passOptimistic: pass(value.optimistic) });
  };
  add('minSunFraction', constraints.minSunFraction, m.sun.visibleFraction, true);
  add('maxDarknessMs', constraints.maxDarknessMs, m.sun.longestOutageMs, false);
  add('maxEarthBlackoutMs', constraints.maxEarthBlackoutMs, m.earth.longestOutageMs, false);
  add('minBothFraction', constraints.minBothFraction, m.bothFraction, true);
  return out;
}

/** Confirmed: passes at the cautious bound. Possible: only at the optimistic bound. Fail: neither. */
export function evaluate(profile: Pick<MissionProfile, 'constraints'>, m: Metrics): Outcome {
  const checks = constraintChecks(profile.constraints, m);
  if (checks.every((c) => c.passCautious)) return 'Confirmed';
  if (checks.every((c) => c.passOptimistic)) return 'Possible';
  return 'Fail';
}

/**
 * Delay explorer (Part 8). `sunIntervals` are computed once over the whole range
 * [startRange[0], startRange[1] + durationMs); each candidate start is an overlap query.
 */
export function delayExplorer(
  sunIntervals: Interval[],
  startRangeMs: [number, number],
  durationMs: number,
  stepMs: number = DAY_MS,
): DelayPoint[] {
  const [from, to] = startRangeMs;
  const out: DelayPoint[] = [];
  for (let startMs = from; startMs <= to; startMs += stepMs) {
    const window = { startMs, endMs: startMs + durationMs };
    const m = metrics(clipIntervals(sunIntervals, window.startMs, window.endMs), [], window);
    out.push({ startMs, sunFractionCautious: m.sun.visibleFraction.cautious, longestDarknessMs: m.sun.longestOutageMs.cautious });
  }
  return out;
}

/**
 * Part 8 preset challenges for Game mode. Arbitrary example values (assumption), always labelled
 * "example challenge". They use the same four constraints as the profiles: nothing outside Part 6.
 */
export const EXAMPLE_CHALLENGES: MissionProfile[] = [
  { id: 'two-weeks-of-light', name: 'Two weeks of light', durationMs: 14 * DAY_MS, example: true,
    constraints: { minSunFraction: 0.7, maxDarknessMs: 30 * HOUR_MS } },
  { id: 'keep-earth-in-view', name: 'Keep Earth in view', durationMs: 14 * DAY_MS, example: true,
    constraints: { maxEarthBlackoutMs: 24 * HOUR_MS, minBothFraction: 0.5 } },
  { id: 'a-full-lunar-day', name: 'A full lunar day', durationMs: 29.5 * DAY_MS, example: true,
    constraints: { minSunFraction: 0.6, maxDarknessMs: 72 * HOUR_MS, maxEarthBlackoutMs: 72 * HOUR_MS } },
];

/** Stars for a challenge result: Confirmed 2, Possible 1, Fail 0. Read from the outcome only, never from weights. */
export const starsFor = (o: Outcome): 0 | 1 | 2 => (o === 'Confirmed' ? 2 : o === 'Possible' ? 1 : 0);
