/**
 * Loads the curated site list (CONTRACTS section 3) into the Site type of section 6.
 */

import type { HorizonProfile, LanderClass, Site, Tier } from '../core/types';
import { dataUrl } from './dataBase';
import { parseHorizonJson } from './horizonJson';

export type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

const TIERS: readonly Tier[] = ['terrain_20m', 'terrain_80m', 'geometric'];

interface SiteJson {
  id: string;
  name: string;
  category: string;
  lat_deg: number;
  lon_deg_east: number;
  coord_kind: string;
  coord_source: string;
  coord_note: string;
  tier: string;
  verified: boolean;
}

/** Maps one sites.json entry; throws if a field the app relies on is missing or out of range. */
export function siteFromJson(e: SiteJson): Site {
  const ok =
    e && typeof e.id === 'string' && typeof e.name === 'string' &&
    Number.isFinite(e.lat_deg) && e.lat_deg >= -90 && e.lat_deg <= 90 &&
    Number.isFinite(e.lon_deg_east) && e.lon_deg_east >= -180 && e.lon_deg_east <= 180 &&
    TIERS.includes(e.tier as Tier);
  if (!ok) throw new Error(`Bad sites.json entry: ${JSON.stringify(e?.id ?? e)}`);
  return {
    id: e.id,
    name: e.name,
    latDeg: e.lat_deg,
    lonDegEast: e.lon_deg_east,
    tier: e.tier as Tier,
    category: e.category,
    coordKind: e.coord_kind,
    coordSource: e.coord_source,
    coordNote: e.coord_note,
    verified: e.verified === true,
  };
}

export async function loadSites(fetchFn: FetchFn = fetch): Promise<Site[]> {
  const res = await fetchFn(dataUrl('sites.json'));
  if (!res.ok) throw new Error(`sites.json: HTTP ${res.status}`);
  const raw = (await res.json()) as SiteJson[];
  if (!Array.isArray(raw)) throw new Error('sites.json must be an array');
  return raw.map(siteFromJson);
}

/** Curated horizon file `horizon/<site>_<class>.json` (CONTRACTS section 4). Rejects on any failure. */
export async function loadCuratedHorizon(siteId: string, landerClass: LanderClass, fetchFn: FetchFn = fetch): Promise<HorizonProfile> {
  const res = await fetchFn(dataUrl(`horizon/${siteId}_${landerClass}.json`));
  if (!res.ok) throw new Error(`No horizon file for ${siteId} (${landerClass}): HTTP ${res.status}`);
  const profile = parseHorizonJson(await res.json());
  if (profile.siteId !== siteId || profile.landerClass !== landerClass) {
    throw new Error(`Horizon file is for ${profile.siteId} (${profile.landerClass}), not ${siteId} (${landerClass})`);
  }
  return profile;
}
