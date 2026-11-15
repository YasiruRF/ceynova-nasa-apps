/** Proposed T2.6 interfaces; owner review pending. No mock-layer dependency. */
import type { CoverageRange, CoverageSummary, Interpretations, StateDurationsMs } from './types';

export interface Constraints {
  readonly minSunFraction?: number;
  readonly maxDarknessMs?: number;
  readonly maxEarthBlackoutMs?: number;
  readonly minBothFraction?: number;
}
export type ConstraintKey = keyof Constraints;
export interface ConstraintProfile {
  readonly durationMs: number;
  readonly constraints: Readonly<Constraints>;
}
export interface MissionProfile extends ConstraintProfile {
  readonly id: string;
  readonly name: string;
  readonly example: true;
  readonly label: 'example profile';
  readonly provenance: 'assumption';
}
export type Outcome = 'Confirmed' | 'Possible' | 'Fail';
export type ConstraintCheck = {
  key: ConstraintKey;
  limit: number;
  comparison: 'minimum' | 'maximum';
  unit: 'fraction' | 'ms';
  section: 'sun' | 'earth' | 'combined';
  coverage: CoverageSummary;
} & (
  | { status: 'complete'; value: Interpretations<number>;
      pass: Interpretations<boolean>; headroom: Interpretations<number> }
  | { status: 'incomplete'; value: null; pass: null; headroom: null;
      reason: 'metric_unavailable' }
);
export type EvaluationResult = {
  window: CoverageRange;
  durationMs: number;
  checks: ConstraintCheck[];
} & (
  | { status: 'complete'; outcome: Outcome }
  | { status: 'incomplete'; outcome: null }
);
export interface DelayExplorerOptions {
  candidateStarts: CoverageRange;
  durationMs: number;
  stepMs?: number;
}
export type DelayPoint = {
  startMs: number;
  endMs: number;
  coverage: CoverageSummary;
  knownDurationsMs: StateDurationsMs;
} & (
  | { status: 'complete'; sunFractionCautious: number; longestDarknessMs: number }
  | { status: 'incomplete'; sunFractionCautious: null; longestDarknessMs: null }
);
export interface DelayExplorerResult {
  candidateStarts: CoverageRange;
  durationMs: number;
  stepMs: number;
  observationWindow: CoverageRange;
  points: DelayPoint[];
}
