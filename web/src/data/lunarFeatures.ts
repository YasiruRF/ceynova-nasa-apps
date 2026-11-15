import type { PinPlacement } from '../gl/scenes/moon';
import rawFeatures from './lunarFeatures.json';

export type LunarFeatureType = 'Crater' | 'Mons' | 'Mare';

export interface LunarFeature {
  id: string;
  name: string;
  featureType: LunarFeatureType;
  latDeg: number;
  lonDegEast: number;
  diameterKm: number;
  source: string;
}

interface GeoJsonFeature {
  type: 'Feature';
  id: string;
  properties: {
    name: string;
    featureType: LunarFeatureType;
    diameterKm: number;
    source: string;
  };
  geometry: {
    type: 'Point';
    coordinates: [number, number];
  };
}

/** Curated IAU/USGS lunar feature labels, strictly separate from landing-site records. */
export const LUNAR_FEATURES: ReadonlyArray<LunarFeature> = (
  rawFeatures.features as unknown as ReadonlyArray<GeoJsonFeature>
).map((f) => ({
  id: f.id,
  name: f.properties.name,
  featureType: f.properties.featureType,
  lonDegEast: f.geometry.coordinates[0],
  latDeg: f.geometry.coordinates[1],
  diameterKm: f.properties.diameterKm,
  source: f.properties.source,
}));

/**
 * Filter projected lunar feature placements so they neither collide with
 * landing site pins nor overlap each other. Nearest features take priority.
 */
export function visibleFeatureLabels(
  features: ReadonlyArray<PinPlacement>,
  sitePins: ReadonlyArray<PinPlacement>,
  width: number,
  height: number,
  box: { w: number; h: number } = { w: 148, h: 26 },
  siteClearance: { w: number; h: number } = { w: 165, h: 32 },
): Set<string> {
  const occupiedSites = sitePins.filter((s) => s.visible);
  const shown: PinPlacement[] = [];
  const ordered = features.filter((f) => f.visible).sort((a, b) => a.depth - b.depth);

  for (const f of ordered) {
    const collidesWithSite = occupiedSites.some(
      (s) =>
        Math.abs((s.x - f.x) * width) < siteClearance.w &&
        Math.abs((s.y - f.y) * height) < siteClearance.h,
    );
    if (collidesWithSite) continue;

    const collidesWithFeature = shown.some(
      (q) => Math.abs((q.x - f.x) * width) < box.w && Math.abs((q.y - f.y) * height) < box.h,
    );
    if (!collidesWithFeature) shown.push(f);
  }

  return new Set(shown.map((f) => f.id));
}
