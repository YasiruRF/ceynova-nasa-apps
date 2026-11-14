/**
 * Turns a site choice into the horizon the app will actually use, and the tier that goes with it
 * (T3.9 done-when: the tier badge always matches what was actually computed).
 *
 * The tier is read from the returned profile, never from what was requested: a curated
 * terrain site whose file fails to load, or a custom point whose backend call fails, is geometric
 * and carries a visible fallback note.
 */

import { DEFAULT_OBSERVER_HEIGHT_M } from '../core/config';
import { insideTerrainCoverage, poleWarning } from '../core/coords';
import type { HorizonProfile, LanderClass, Site, Tier } from '../core/types';
import { BACKEND_FAILURE_TEXT, type BackendResult } from './backendClient';
import { flatHorizon } from './horizonJson';

export type SiteChoice =
  | { kind: 'curated'; site: Site }
  | { kind: 'custom'; latDeg: number; lonDegEast: number };

export interface ResolvedHorizon {
  label: string;
  latDeg: number;
  lonDegEast: number;
  /** null for a custom point. */
  site: Site | null;
  /** The tier of `horizon`, always derived from it. */
  tier: Tier;
  horizon: HorizonProfile;
  /** Why the result is geometric when terrain was wanted; null when nothing fell back. */
  fallback: string | null;
  poleWarning: string | null;
}

export interface ResolveDeps {
  loadCurated: (siteId: string, landerClass: LanderClass) => Promise<HorizonProfile>;
  fetchCustom: (latDeg: number, lonDegEast: number, heightM: number, landerClass: LanderClass) => Promise<BackendResult>;
}

/** The tier a profile really has: no DEM resolution = geometric; 20 m and 80 m are the two terrain tiers. */
export function tierOf(profile: HorizonProfile): Tier | null {
  if (profile.resolutionM === null) return 'geometric';
  if (profile.resolutionM === 20) return 'terrain_20m';
  if (profile.resolutionM === 80) return 'terrain_80m';
  return null; // a resolution the app has no tier for
}

export const TIER_LABEL: Record<Tier, string> = {
  terrain_20m: 'Terrain-aware · 20 m DEM',
  terrain_80m: 'Terrain-aware · 80 m DEM',
  geometric: 'Geometric · flat horizon',
};

export async function resolveHorizon(
  choice: SiteChoice,
  landerClass: LanderClass,
  deps: ResolveDeps,
  heightM: number = DEFAULT_OBSERVER_HEIGHT_M,
): Promise<ResolvedHorizon> {
  const isCustom = choice.kind === 'custom';
  const latDeg = isCustom ? choice.latDeg : choice.site.latDeg;
  const lonDegEast = isCustom ? choice.lonDegEast : choice.site.lonDegEast;
  const siteId = isCustom ? 'custom' : choice.site.id;
  const base = {
    label: isCustom ? `Custom point ${latDeg}°, ${lonDegEast}° E` : choice.site.name,
    latDeg,
    lonDegEast,
    site: isCustom ? null : choice.site,
    poleWarning: poleWarning(latDeg, lonDegEast),
  };
  const geometric = (fallback: string | null): ResolvedHorizon => ({
    ...base,
    tier: 'geometric',
    horizon: flatHorizon(siteId, landerClass, heightM),
    fallback,
  });
  const accept = (profile: HorizonProfile): ResolvedHorizon => {
    const tier = tierOf(profile);
    if (tier === null || tier === 'geometric') {
      return geometric(`Terrain data has an unexpected resolution (${String(profile.resolutionM)} m)`);
    }
    return { ...base, tier, horizon: profile, fallback: null };
  };

  if (!isCustom) {
    if (choice.site.tier === 'geometric') return geometric(null);
    try {
      return accept(await deps.loadCurated(choice.site.id, landerClass));
    } catch {
      return geometric(`Terrain data unavailable for the ${landerClass} lander class`);
    }
  }

  if (!insideTerrainCoverage(latDeg)) return geometric('Outside the terrain data (80–90°S)');
  let res: BackendResult;
  try {
    res = await deps.fetchCustom(latDeg, lonDegEast, heightM, landerClass);
  } catch (err) {
    res = { ok: false, reason: 'network', detail: (err as Error).message };
  }
  if (!res.ok) return geometric(BACKEND_FAILURE_TEXT[res.reason]);
  return accept(res.profile);
}
