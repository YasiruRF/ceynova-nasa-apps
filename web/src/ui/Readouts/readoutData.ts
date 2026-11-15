import { clearance, visState } from '../../core/visibility';
import { skyOf } from '../../core/geometry';
import { resolveObserverAltitudeM } from '../../core/observer';
import { MARGIN_DEG } from '../../core/config';
import { tierOf } from '../../data/science';
import type { BodyName, EphemerisSample, HorizonProfile, Site, VisState } from '../../core/types';

/**
 * Live readouts at the clock time (T3.5, Part 6): elevation, azimuth, clearance above the terrain
 * horizon at that azimuth, and the visibility state beside each. Angles to 0.1 degree. All the
 * arithmetic is in core/geometry and core/visibility; this only joins them and formats the result.
 */

export interface BodyReadout {
  azDeg: number;
  elDeg: number;
  /** Null where the horizon profile has no reliable value at this azimuth. */
  clearanceDeg: number | null;
  state: VisState | 'unknown';
}

export type Readout = Record<BodyName, BodyReadout>;

/** Shared numerical view binding: use the profile's observer and actual computed tier. */
export function readoutForProfile(sample: EphemerisSample, site: Site, horizon: HorizonProfile): Readout {
  return computeReadout(sample, site, resolveObserverAltitudeM(site, horizon, horizon.observerHeightM),
    horizon, MARGIN_DEG[tierOf(horizon)]);
}

export function computeReadout(
  sample: EphemerisSample,
  site: Pick<Site, 'latDeg' | 'lonDegEast'>,
  altitudeM: number,
  horizon: Pick<HorizonProfile, 'azStepDeg' | 'n' | 'elevationDeg' | 'valid'>,
  marginDeg: number,
): Readout {
  const one = (body: BodyName): BodyReadout => {
    const sky = skyOf(body, sample, site, altitudeM);
    const c = clearance(sky, horizon); // canonical upper limb and exact-knot validity
    return { azDeg: sky.azDeg, elDeg: sky.elDeg, clearanceDeg: c, state: visState(c, marginDeg) ?? 'unknown' };
  };
  return { sun: one('sun'), earth: one('earth') };
}

/** "+1.6°" with an explicit sign for elevations and clearances; 0.1 degree as Part 6 asks. */
export const formatSigned = (deg: number): string => `${deg >= 0 ? '+' : '−'}${Math.abs(deg).toFixed(1)}°`;
export const formatAz = (deg: number): string => `${deg.toFixed(1)}°`;
