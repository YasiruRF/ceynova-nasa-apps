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

/** Show the pole warning within this many degrees of either pole (Part05 "Pole edge case"). */
export const POLE_WARNING_DEG = 0.05;

/**
 * Custom points north of this latitude are geometric (Part05, Part03 "Coverage": the DEM covers 80–90°S).
 * The DEM square holds data a little further north in some directions (Part03 DEM-edge rule), but the
 * team decided to keep the 80°S rule for custom points.
 */
export const TERRAIN_NORTH_LIMIT_DEG = -80;

/** Default observer height in metres (Part03: "about 2 m", unverified; T1.8 will source lander heights). */
export const DEFAULT_OBSERVER_HEIGHT_M = 2;

/** Backend /horizon request settings (CONTRACTS section 5). */
export const BACKEND_MAX_RANGE_KM = 150;
export const BACKEND_AZ_STEP_DEG = 0.5;
/** After this long without a reply the backend counts as unavailable (assumption; a free-tier host can be slow to wake). */
export const BACKEND_TIMEOUT_MS = 20_000;
