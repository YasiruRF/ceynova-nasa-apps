import type { Tier } from './types';

/**
 * Visibility margin half-widths in degrees per fidelity tier (docs/CONTRACTS.md §1).
 * Starting guesses to be tuned in Part 6; tagged as assumption in the UI.
 */
export const MARGIN_DEG: Record<Tier, number> = {
  terrain_20m: 0.25,
  terrain_80m: 0.5,
  geometric: 0.05,
};

/** Numerical resolution, not scientific margins. See docs/T2.3_Visibility_Intervals.md. */
export const INTERVAL_LIMITS = {
  bracketMs: 600_000,
  probeMs: 30_000,
  toleranceMs: 100,
  endpointInsetMs: 1,
};

/** T2.6 numerical bounds, not scientific margins. Proposed semantics: docs/T2.6_Constraints_Profiles_Scoring.md. */
export const SCORING_LIMITS = {
  maxMissionDurationMs: 365 * 86_400_000,
  defaultCandidateStepMs: 86_400_000,
  maxDelayCandidates: 10_000,
} as const;
