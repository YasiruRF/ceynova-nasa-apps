import type { Tier } from './types';

/**
 * Visibility margin half-widths in degrees per fidelity tier (docs/CONTRACTS.md §1).
 * Starting guesses to be tuned in Part 6; tagged as assumption in the UI.
 */
export const MARGIN_DEG: Record<Tier, number> = {
  terrain_20m: 0.25,
  terrain_60m: 0.4, // T5.11: between the 20 m and 80 m guesses, scaled with DEM resolution (assumption)
  terrain_80m: 0.5,
  geometric: 0.05,
};

/**
 * Northernmost latitude the south-polar DEM serves directly; points north of this up to
 * BACKEND_SLDEM_MAX_LAT_DEG use on-demand 60 m SLDEM2015 / LDEM_60S patches when the backend is up.
 */
export const BACKEND_MAX_LAT_DEG = -80;
export const BACKEND_SLDEM_MAX_LAT_DEG = 55;

/** A custom point this close to a pole (degrees of latitude) gets a warning: longitude loses meaning. */
export const POLE_WARNING_DEG = 0.05;

/**
 * Runs of years that have an ephemeris file (docs/CONTRACTS.md section 2; data/README.md lists them).
 * A scenario whose window leaves every run cannot be computed, so the compare view disables it with a
 * message (Part 8, warnings). T5.7 added the Apollo era, 2019 and 2035 to 2040.
 */
export const EPHEMERIS_COVERAGE_YEARS = [
  { first: 1969, last: 1972 },
  { first: 2019, last: 2019 },
  { first: 2024, last: 2040 },
] as const;

/**
 * The 2D companion shows a south polar inset only for a site at or south of this latitude
 * (T4.6, Part 7): the rest of the Moon is shown by the main disc.
 */
export const POLAR_INSET_MAX_LAT_DEG = -80;

/**
 * Observer height above local ground and illustrative array area per lander class (assumption; data/lander_classes.json, T1.8).
 * Used for geometric fallback and illustrative power inputs; terrain horizon files carry the height they were computed with.
 */
export const OBSERVER_HEIGHT_M = { small: 1.5, medium: 2, large: 5 } as const;
export const LANDER_PANEL_AREA_M2 = { small: 1, medium: 2, large: 6 } as const;

/** Numerical resolution, not scientific margins. See docs/T2.3_Visibility_Intervals.md. */
export const INTERVAL_LIMITS = {
  bracketMs: 600_000,
  probeMs: 30_000,
  toleranceMs: 100,
  endpointInsetMs: 1,
};

/** T2.6 numerical bounds, not scientific margins. See docs/T2.6_Constraints_Profiles_Scoring.md. */
export const SCORING_LIMITS = {
  maxMissionDurationMs: 365 * 86_400_000,
  defaultCandidateStepMs: 86_400_000,
  maxDelayCandidates: 10_000,
} as const;
