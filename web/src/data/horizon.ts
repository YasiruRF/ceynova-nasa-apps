import type { HorizonProfile, LanderClass } from '../core/types';

interface RawHorizonFile {
  format: number;
  site_id: string;
  lander_class: LanderClass;
  observer_height_m: number;
  az_step_deg: number;
  n: number;
  elevation_deg: number[];
  valid: number[];
  partial: boolean;
  dem?: { resolution_m?: number | null } | null;
}

/** Parses a CONTRACTS section 4 horizon JSON object into a typed HorizonProfile. */
export function parseHorizonProfile(raw: unknown): HorizonProfile {
  if (!raw || typeof raw !== 'object') throw new Error('Horizon file is not an object');
  const r = raw as RawHorizonFile;
  if (r.format !== 1) throw new Error(`Unsupported horizon format: ${String(r.format)}`);
  if (!Array.isArray(r.elevation_deg) || !Array.isArray(r.valid) || r.elevation_deg.length !== r.n) {
    throw new Error('Invalid horizon profile arrays');
  }
  return {
    siteId: r.site_id,
    landerClass: r.lander_class,
    observerHeightM: r.observer_height_m,
    azStepDeg: r.az_step_deg,
    n: r.n,
    elevationDeg: new Float32Array(r.elevation_deg),
    valid: new Uint8Array(r.valid),
    partial: Boolean(r.partial),
    resolutionM: r.dem?.resolution_m ?? null,
  };
}

/**
 * Fetches `horizon/<siteId>_<landerClass>.json`.
 * Returns `null` when the file is absent (e.g. geometric sites have no terrain profile).
 */
export async function fetchHorizon(
  baseUrl: string,
  siteId: string,
  landerClass: LanderClass = 'medium',
): Promise<HorizonProfile | null> {
  const res = await fetch(`${baseUrl}horizon/${siteId}_${landerClass}.json`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Failed to load horizon (${res.status})`);
  return parseHorizonProfile(await res.json());
}
