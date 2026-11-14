/**
 * Result shapes for the mock science layer (T3.0).
 *
 * CONTRACTS section 6 names the functions but not these return shapes, so they
 * are provisional: T2.4 and T2.6 own the final ones. `cautious` is always the
 * pessimistic end of a range and `optimistic` the favourable end (Part 6).
 */

export interface MetricRange {
  cautious: number;
  optimistic: number;
}

/** Part 6, "Per body, over the chosen window". Durations in ms, fractions 0..1. */
export interface BodyMetrics {
  visibleFraction: MetricRange;
  longestVisibleMs: MetricRange;
  longestOutageMs: MetricRange;
  outageCount: MetricRange;
}

/** Part 6 metric set. */
export interface Metrics {
  windowMs: number;
  sun: BodyMetrics;
  earth: BodyMetrics;
  bothFraction: MetricRange;
  neitherFraction: MetricRange;
  longestBothMs: MetricRange;
  longestNeitherMs: MetricRange;
}

/** A rise or set as a range: the time spent inside the margin band (Part 5). */
export interface EventRange {
  kind: 'rise' | 'set';
  earliestMs: number;
  latestMs: number;
}

export type Outcome = 'Confirmed' | 'Possible' | 'Fail';

/** Part 8 constraints. An absent key is not checked. */
export interface Constraints {
  minSunFraction?: number;
  maxDarknessMs?: number;
  maxEarthBlackoutMs?: number;
  minBothFraction?: number;
}

export type ConstraintKey = keyof Constraints;

export interface MissionProfile {
  id: string;
  name: string;
  durationMs: number;
  constraints: Constraints;
  /** Part 8: starting values are arbitrary and always labelled "example profile". */
  example: true;
}

export interface ConstraintCheck {
  key: ConstraintKey;
  limit: number;
  value: MetricRange;
  passCautious: boolean;
  passOptimistic: boolean;
}

/** One candidate start date in the delay explorer strip (Part 8). */
export interface DelayPoint {
  startMs: number;
  sunFractionCautious: number;
  longestDarknessMs: number;
}
