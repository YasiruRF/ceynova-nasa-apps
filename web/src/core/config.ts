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
