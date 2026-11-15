import { BACKEND_MAX_LAT_DEG, OBSERVER_HEIGHT_M } from '../../core/config';
import { createGeometricHorizon } from '../../core/observer';
import type { HorizonProfile, LanderClass, Site, Tier } from '../../core/types';
import { FAILURE_LABEL, fetchCustomHorizon, type BackendOptions } from '../../data/backendClient';
import type { Coords } from './customCoords';

export const CUSTOM_ID = 'custom';
/** ASSUMPTION: observer height for a custom point, the same 2 m the catalogue sites use. */
export const CUSTOM_HEIGHT_M = 2;

export interface CustomSiteResult {
  site: Site;
  /** Terrain profile from the backend, or null when the result is geometric. */
  profile: HorizonProfile | null;
  /** Plain-language label of how the tier was reached. Always shown next to the badge. */
  note: string;
}

function build(coords: Coords, tier: Tier): Site {
  return {
    id: CUSTOM_ID,
    name: `Custom point ${coords.latDeg.toFixed(3)}, ${coords.lonDegEast.toFixed(3)}`,
    latDeg: coords.latDeg,
    lonDegEast: coords.lonDegEast,
    tier,
    category: 'custom',
    coordKind: 'custom',
    coordSource: 'Entered by you',
    coordNote: '',
    verified: true,
  };
}

/**
 * Chooses how a custom point is computed (T3.9). A point inside the DEM asks the backend; any other
 * point, and any failure, is geometric with a visible label. The tier on the result is the one that
 * was actually computed.
 */
export async function resolveCustomSite(
  coords: Coords,
  backendUrl: string | undefined,
  opts: BackendOptions = {},
  landerClass: LanderClass = 'medium',
): Promise<CustomSiteResult> {
  if (coords.latDeg > BACKEND_MAX_LAT_DEG) {
    return {
      site: build(coords, 'geometric'),
      profile: null,
      note: `North of ${Math.abs(BACKEND_MAX_LAT_DEG)}\u00b0 S there is no terrain data, so this point uses a geometric flat horizon.`,
    };
  }
  const r = await fetchCustomHorizon(backendUrl, { ...coords, heightM: OBSERVER_HEIGHT_M[landerClass] }, opts);
  if (r.ok && r.profile.landerClass !== landerClass) {
    return { site: build(coords, 'geometric'), profile: null,
      note: 'Terrain data unavailable: the backend profile class does not match the selected scientific class. Showing a geometric flat horizon instead.' };
  }
  if (r.ok) {
    // Geometry must use the coordinates the backend actually computed (they are rounded).
    const used = { latDeg: r.profile.latDeg, lonDegEast: r.profile.lonDegEast };
    return {
      site: build(used, r.tier),
      profile: { ...r.profile, siteId: CUSTOM_ID },
      note: `Terrain computed by the backend at ${r.profile.resolutionM} m resolution.`,
    };
  }
  return {
    site: build(coords, 'geometric'),
    profile: null,
    note: `Terrain data unavailable: ${FAILURE_LABEL[r.reason]} Showing a geometric flat horizon instead.`,
  };
}

/** Geometric profile for a custom point that has no terrain (same assumption as a flat catalogue site). */
export function geometricProfileFor(site: Site): HorizonProfile {
  return createGeometricHorizon(site, 'medium', CUSTOM_HEIGHT_M);
}
