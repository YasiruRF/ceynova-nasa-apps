import type { Site, Tier } from '../core/types';

/**
 * Loader for the site catalogue `sites.json` (CONTRACTS section 3). The file uses
 * snake_case; the app uses the `Site` type of CONTRACTS section 6. Nothing is
 * filled in: an entry that lacks a required field is an error, not a guess.
 */

const TIERS: readonly Tier[] = ['terrain_20m', 'terrain_60m', 'terrain_80m', 'geometric'];

export class SitesError extends Error {}

function str(entry: Record<string, unknown>, key: string, i: number): string {
  const v = entry[key];
  if (typeof v !== 'string' || v === '') throw new SitesError(`sites.json entry ${i}: "${key}" is missing`);
  return v;
}

function num(entry: Record<string, unknown>, key: string, i: number, lo: number, hi: number): number {
  const v = entry[key];
  if (typeof v !== 'number' || !Number.isFinite(v) || v < lo || v > hi) {
    throw new SitesError(`sites.json entry ${i}: "${key}" must be a number from ${lo} to ${hi}`);
  }
  return v;
}

export function parseSites(json: unknown): Site[] {
  if (!Array.isArray(json)) throw new SitesError('sites.json must be an array');
  const seen = new Set<string>();
  return json.map((raw, i) => {
    if (typeof raw !== 'object' || raw === null) throw new SitesError(`sites.json entry ${i} is not an object`);
    const e = raw as Record<string, unknown>;
    const id = str(e, 'id', i);
    if (seen.has(id)) throw new SitesError(`sites.json: id "${id}" appears twice`);
    seen.add(id);
    if (e.frame !== 'MOON_ME') throw new SitesError(`sites.json entry ${i}: frame must be MOON_ME`);
    const tier = str(e, 'tier', i) as Tier;
    if (!TIERS.includes(tier)) throw new SitesError(`sites.json entry ${i}: unknown tier "${tier}"`);
    return {
      id,
      name: str(e, 'name', i),
      latDeg: num(e, 'lat_deg', i, -90, 90),
      lonDegEast: num(e, 'lon_deg_east', i, -180, 360),
      tier,
      category: str(e, 'category', i),
      coordKind: str(e, 'coord_kind', i),
      coordSource: str(e, 'coord_source', i),
      coordNote: typeof e.coord_note === 'string' ? e.coord_note : '',
      verified: e.verified === true,
      dateLandedUtc: typeof e.date_landed_utc === 'string' ? e.date_landed_utc : null,
    };
  });
}

/** Fetches `<base>sites.json`. Rejects with SitesError when it is missing or malformed. */
export async function fetchSites(baseUrl: string): Promise<Site[]> {
  let res: Response;
  try {
    res = await fetch(`${baseUrl}sites.json`);
  } catch {
    throw new SitesError('The site list could not be loaded (network).');
  }
  if (!res.ok) throw new SitesError(`The site list could not be loaded (HTTP ${res.status}).`);
  return parseSites(await res.json());
}
