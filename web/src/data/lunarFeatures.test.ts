import { describe, expect, it } from 'vitest';
import sitesCatalogue from '../../../data/sites.json';
import type { PinPlacement } from '../gl/scenes/moon';
import { LUNAR_FEATURES, visibleFeatureLabels } from './lunarFeatures';
import rawFeatures from './lunarFeatures.json';

describe('lunarFeatures GeoJSON dataset', () => {
  it('is valid RFC 7946 FeatureCollection with IAU/USGS source attribution', () => {
    expect(rawFeatures.type).toBe('FeatureCollection');
    expect(Array.isArray(rawFeatures.features)).toBe(true);
    expect(rawFeatures.features.length).toBeGreaterThanOrEqual(10);

    const ids = new Set<string>();
    for (const feature of rawFeatures.features) {
      expect(feature.type).toBe('Feature');
      expect(feature.geometry.type).toBe('Point');
      const [lon, lat] = feature.geometry.coordinates;
      expect(lon).toBeGreaterThanOrEqual(-180);
      expect(lon).toBeLessThanOrEqual(180);
      expect(lat).toBeGreaterThanOrEqual(-90);
      expect(lat).toBeLessThanOrEqual(90);
      expect(feature.properties.name.length).toBeGreaterThan(0);
      expect(feature.properties.diameterKm).toBeGreaterThan(0);
      expect(feature.properties.source).toContain('planetarynames.wr.usgs.gov');
      expect(ids.has(feature.id)).toBe(false);
      ids.add(feature.id);
    }
  });

  it('keeps feature IDs distinct from curated landing sites', () => {
    const sites = sitesCatalogue as Array<{ id: string }>;
    const siteIds = new Set(sites.map((s) => s.id));
    expect(siteIds.size).toBeGreaterThan(0);
    for (const feature of LUNAR_FEATURES) {
      expect(siteIds.has(feature.id)).toBe(false);
    }
  });
});

describe('visibleFeatureLabels collision avoidance', () => {
  const makePin = (id: string, x: number, y: number, depth = 3, visible = true): PinPlacement => ({
    id,
    x,
    y,
    depth,
    visible,
  });

  it('suppresses feature labels near visible landing sites', () => {
    const sitePins = [makePin('shackleton_rim', 0.5, 0.5, 3, true)];
    const features = [
      makePin('shackleton', 0.51, 0.505, 3.01, true),
      makePin('tycho', 0.8, 0.8, 3.2, true),
    ];
    const shown = visibleFeatureLabels(features, sitePins, 1280, 720);
    expect(shown.has('shackleton')).toBe(false);
    expect(shown.has('tycho')).toBe(true);
  });

  it('keeps only the nearest feature when two feature labels overlap', () => {
    const features = [
      makePin('farther', 0.3, 0.3, 4.0, true),
      makePin('nearer', 0.31, 0.305, 2.5, true),
    ];
    const shown = visibleFeatureLabels(features, [], 1000, 1000);
    expect(shown.has('nearer')).toBe(true);
    expect(shown.has('farther')).toBe(false);
  });

  it('ignores non-visible features and non-visible sites', () => {
    const sitePins = [makePin('hidden_site', 0.5, 0.5, 2, false)];
    const features = [
      makePin('hidden_feat', 0.2, 0.2, 2, false),
      makePin('clear_feat', 0.5, 0.5, 3, true),
    ];
    const shown = visibleFeatureLabels(features, sitePins, 1000, 1000);
    expect(shown.has('hidden_feat')).toBe(false);
    expect(shown.has('clear_feat')).toBe(true);
  });
});
