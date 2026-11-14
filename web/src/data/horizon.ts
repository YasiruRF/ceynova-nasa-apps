import { resolveObserverAltitudeM } from '../core/observer';
import type { HorizonProfile, LanderClass, Site } from '../core/types';

export const HORIZON_FORMAT = 2;

export interface HorizonSelection {
  site: Pick<Site, 'id' | 'latDeg' | 'lonDegEast'>;
  landerClass: LanderClass;
  observerHeightM: number;
}

export type HorizonDataResult =
  | { ok: true; profile: HorizonProfile }
  | { ok: false; reason: 'terrain_data_unavailable'; detail: string };

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('expected a profile object');
  return value as Record<string, unknown>;
}

function number(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`${field} must be a finite number`);
  return value;
}

/** Data boundary only: parses a decoded JSON object; no fetch, cache, UI or visibility calculation.
 * A legacy cached response is unavailable, never terrain with an invented zero ground.
 */
export function parseHorizonProfile(value: unknown, selection: HorizonSelection): HorizonDataResult {
  try {
    const doc = object(value);
    if (doc.format !== HORIZON_FORMAT) throw new Error('horizon format 2 is required; regenerate legacy terrain profiles');
    if (doc.site_id !== selection.site.id || doc.lander_class !== selection.landerClass
        || !['small', 'medium', 'large'].includes(selection.landerClass)) {
      throw new Error('profile does not match the selected site and lander class');
    }
    const latDeg = number(doc.lat_deg, 'lat_deg');
    const lonDegEast = number(doc.lon_deg_east, 'lon_deg_east');
    if (Math.abs(latDeg) > 90 || Math.abs(lonDegEast) > 180) throw new Error('profile coordinates are out of range');
    const groundElevationM = number(doc.ground_elevation_m, 'ground_elevation_m');
    const observerHeightM = number(doc.observer_height_m, 'observer_height_m');
    const n = number(doc.n, 'n');
    const azStepDeg = number(doc.az_step_deg, 'az_step_deg');
    if (!Number.isInteger(n) || n < 1 || azStepDeg <= 0 || Math.abs(n * azStepDeg - 360) > 1e-9
        || doc.az_zero !== 'north' || doc.az_direction !== 'clockwise') {
      throw new Error('invalid horizon azimuth grid');
    }
    if (!Array.isArray(doc.elevation_deg) || doc.elevation_deg.length !== n
        || !doc.elevation_deg.every((v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 90)
        || !Array.isArray(doc.valid) || doc.valid.length !== n || !doc.valid.every((v) => v === 0 || v === 1)
        || typeof doc.partial !== 'boolean' || doc.partial !== doc.valid.includes(0)) {
      throw new Error('invalid horizon samples, validity mask or partial flag');
    }
    const dem = object(doc.dem);
    const resolutionM = number(dem.resolution_m, 'dem.resolution_m');
    if (dem.frame !== 'MOON_ME' || resolutionM <= 0 || typeof dem.product !== 'string' || !dem.product
        || typeof dem.retrieved_utc !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(dem.retrieved_utc)
        || number(doc.max_range_km, 'max_range_km') <= 0
        || doc.method !== 'great-circle ray march, curvature included'
        || typeof doc.generated_utc !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(doc.generated_utc)) {
      throw new Error('invalid horizon provenance');
    }
    if ('resolution_m' in doc && doc.resolution_m !== resolutionM) throw new Error('API resolution disagrees with DEM metadata');
    const profile: HorizonProfile = {
      siteId: selection.site.id, landerClass: selection.landerClass, latDeg, lonDegEast,
      groundElevationM, observerHeightM, azStepDeg, n,
      elevationDeg: new Float32Array(doc.elevation_deg), valid: new Uint8Array(doc.valid),
      partial: doc.partial, resolutionM,
    };
    resolveObserverAltitudeM(selection.site, profile, selection.observerHeightM);
    return { ok: true, profile };
  } catch (error) {
    return { ok: false, reason: 'terrain_data_unavailable', detail: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * Fetches `horizon/<siteId>_<landerClass>.json` and validates it against format 2.
 * Returns `null` when the file is absent (404) or unavailable (e.g. legacy format 1 pending migration).
 */
export async function fetchHorizon(
  baseUrl: string,
  selection: HorizonSelection,
): Promise<HorizonProfile | null> {
  const res = await fetch(`${baseUrl}horizon/${selection.site.id}_${selection.landerClass}.json`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Failed to load horizon (${res.status})`);
  const parsed = parseHorizonProfile(await res.json(), selection);
  return parsed.ok ? parsed.profile : null;
}
