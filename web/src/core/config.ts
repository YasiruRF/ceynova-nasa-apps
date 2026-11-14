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

/**
 * Northernmost latitude the terrain backend serves; a custom point north of this is outside the
 * DEM (`outside_dem`, docs/CONTRACTS.md section 5) and is computed geometrically instead.
 */
export const BACKEND_MAX_LAT_DEG = -80;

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
 * Observer height above local ground per lander class, metres (assumption; data/lander_classes.json, T1.8).
 * Used only for the geometric fallback: a terrain horizon file carries the height it was computed with.
 */
export const OBSERVER_HEIGHT_M = { small: 2, medium: 2, large: 2 } as const;

/** Numerical resolution, not scientific margins. See docs/T2.3_Visibility_Intervals.md. */
export const INTERVAL_LIMITS = {
  bracketMs: 600_000,
  probeMs: 30_000,
  toleranceMs: 100,
  endpointInsetMs: 1,
};
