import type { HorizonProfile } from './types';

/**
 * Horizon lookup (T3.5). Pure; no DOM. Provisional home of the clearance arithmetic until the full
 * core/visibility.ts (T2.3) lands; it follows the same rules (CONTRACTS section 4, Part 3):
 *  - azimuth 0 is north, increasing clockwise, samples at `azStepDeg`;
 *  - between two samples the horizon is linearly interpolated;
 *  - an azimuth whose sample is marked invalid is UNKNOWN, never clear and never zero.
 */

/** Horizon elevation in degrees at `azDeg`, or null where the profile has no reliable value there. */
export function horizonElevationAt(h: Pick<HorizonProfile, 'azStepDeg' | 'n' | 'elevationDeg' | 'valid'>, azDeg: number): number | null {
  if (!Number.isFinite(azDeg)) return null;
  const pos = ((((azDeg % 360) + 360) % 360) / h.azStepDeg) % h.n;
  const i0 = Math.floor(pos);
  const i1 = (i0 + 1) % h.n;
  if (h.valid[i0] === 0 || h.valid[i1] === 0) return null;
  const f = pos - i0;
  return h.elevationDeg[i0] + f * (h.elevationDeg[i1] - h.elevationDeg[i0]);
}

/** Elevation minus the horizon at that azimuth (CONTRACTS section 6), or null when the horizon is unknown there. */
export function clearanceDeg(
  elDeg: number,
  azDeg: number,
  h: Pick<HorizonProfile, 'azStepDeg' | 'n' | 'elevationDeg' | 'valid'>,
): number | null {
  const horizon = horizonElevationAt(h, azDeg);
  return horizon === null ? null : elDeg - horizon;
}
