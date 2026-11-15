import { BACKEND_SLDEM_MAX_LAT_DEG, OBSERVER_HEIGHT_M } from '../../core/config';
import { createGeometricHorizon } from '../../core/observer';
import type { HorizonProfile, LanderClass, Site, Tier } from '../../core/types';
import { FAILURE_LABEL, fetchCustomHorizon, type BackendOptions } from '../../data/backendClient';
import type { Coords } from './customCoords';

export const CUSTOM_ID = 'custom';
export const MAX_USER_PINS = 5;
/** ASSUMPTION: observer height for a custom point, the same 2 m the catalogue sites use. */
export const CUSTOM_HEIGHT_M = 2;

export interface CustomSiteResult {
  site: Site;
  /** Terrain profile from the backend, or null when the result is geometric. */
  profile: HorizonProfile | null;
  /** Plain-language label of how the tier was reached. Always shown next to the badge. */
  note: string;
}

export function buildCustomSite(coords: Coords, tier: Tier, id = CUSTOM_ID, name?: string): Site {
  return {
    id,
    name: name ?? `Custom point ${coords.latDeg.toFixed(3)}, ${coords.lonDegEast.toFixed(3)}`,
    latDeg: coords.latDeg,
    lonDegEast: coords.lonDegEast,
    tier,
    category: 'custom',
    coordKind: 'custom',
    coordSource: id === CUSTOM_ID ? 'Entered by you' : 'Pinned by you',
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
  opts: BackendOptions & { id?: string; name?: string } = {},
  landerClass: LanderClass = 'medium',
): Promise<CustomSiteResult> {
  const id = opts.id ?? CUSTOM_ID;
  const name = opts.name;
  if (coords.latDeg > BACKEND_SLDEM_MAX_LAT_DEG) {
    return {
      site: buildCustomSite(coords, 'geometric', id, name),
      profile: null,
      note: `North of ${BACKEND_SLDEM_MAX_LAT_DEG}\u00b0 N there is no terrain data, so this point uses a geometric flat horizon.`,
    };
  }
  const r = await fetchCustomHorizon(backendUrl, { ...coords, heightM: OBSERVER_HEIGHT_M[landerClass] }, opts);
  if (r.ok && r.profile.landerClass !== landerClass) {
    return { site: buildCustomSite(coords, 'geometric', id, name), profile: null,
      note: 'Terrain data unavailable: the backend profile class does not match the selected scientific class. Showing a geometric flat horizon instead.' };
  }
  if (r.ok) {
    // Geometry must use the coordinates the backend actually computed (they are rounded).
    const used = { latDeg: r.profile.latDeg, lonDegEast: r.profile.lonDegEast };
    return {
      site: buildCustomSite(used, r.tier, id, name),
      profile: { ...r.profile, siteId: id },
      note: `Terrain computed by the backend at ${r.profile.resolutionM} m resolution.`,
    };
  }
  return {
    site: buildCustomSite(coords, 'geometric', id, name),
    profile: null,
    note: `Terrain data unavailable: ${FAILURE_LABEL[r.reason]} Showing a geometric flat horizon instead.`,
  };
}

/** Geometric profile for a custom point that has no terrain (same assumption as a flat catalogue site). */
export function geometricProfileFor(site: Site): HorizonProfile {
  return createGeometricHorizon(site, 'medium', CUSTOM_HEIGHT_M);
}
