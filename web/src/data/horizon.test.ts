// @ts-ignore
import * as fs from 'node:fs';
// @ts-ignore
import * as path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchHorizon, parseHorizonProfile, type HorizonSelection } from './horizon';
import { OBSERVER_HEIGHT_M } from '../core/config';
import type { LanderClass } from '../core/types';
import { parseSites } from './sites';

declare const __dirname: string;
const root = path.resolve(__dirname, '../../..');
// Generated through pipeline.horizon.profile.write_profile; checked by Python tests too.
const fixture = JSON.parse(fs.readFileSync(path.join(root, 'tests/fixtures/horizon_v2_synthetic.json'), 'utf8'));
const selection: HorizonSelection = {
  site: { id: 'synthetic_height_site', latDeg: -85, lonDegEast: 30 },
  landerClass: 'medium', observerHeightM: 2,
};

it('validates every catalogue terrain profile against its mapped site, class and configured height', () => {
  const catalogue = JSON.parse(fs.readFileSync(path.join(root, 'data/sites.json'), 'utf8'));
  const sites = parseSites(catalogue);
  let terrainSites = 0, profiles = 0;
  for (const site of sites) {
    const mapped = catalogue.find((entry: { id: string }) => entry.id === site.id).horizon_files;
    if (!mapped) continue;
    terrainSites++;
    for (const cls of ['small', 'medium', 'large'] as LanderClass[]) {
      expect(mapped[cls]).toBe(`horizon/${site.id}_${cls}.json`);
      const doc = JSON.parse(fs.readFileSync(path.join(root, 'data', mapped[cls]), 'utf8'));
      const parsed = parseHorizonProfile(doc, { site, landerClass: cls, observerHeightM: OBSERVER_HEIGHT_M[cls] });
      expect(parsed, `${site.id}/${cls}`).toMatchObject({ ok: true });
      profiles++;
    }
  }
  expect(terrainSites).toBe(27);
  expect(profiles).toBe(81);
});

describe('horizon format 2 data boundary', () => {
  it('preserves Python JSON height precision and the validity mask', () => {
    const result = parseHorizonProfile(fixture, selection);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.detail);
    expect(result.profile.groundElevationM).toBe(1500.1234567890123);
    expect(result.profile.observerHeightM).toBe(2);
    expect(result.profile.latDeg).toBe(-85);
    expect(result.profile.lonDegEast).toBe(30);
    expect(result.profile.partial).toBe(true);
    expect(Array.from(result.profile.valid)).toEqual([1, 1, 0, 1]);
    expect(result.profile.elevationDeg[2]).toBeCloseTo(-0.2, 6);
    expect(result.profile.resolutionM).toBe(20);
  });

  it('accepts negative ground elevation and an API resolution field', () => {
    const result = parseHorizonProfile({ ...fixture, ground_elevation_m: -1500, resolution_m: 20 }, selection);
    expect(result.ok && result.profile.groundElevationM).toBe(-1500);
  });

  it.each([undefined, null, true, false, '2', NaN, Infinity, -Infinity])('rejects invalid height metadata %s', (value) => {
    for (const key of ['ground_elevation_m', 'observer_height_m']) {
      expect(parseHorizonProfile({ ...fixture, [key]: value }, selection).ok).toBe(false);
    }
  });

  it('rejects negative observer height and missing height fields', () => {
    expect(parseHorizonProfile({ ...fixture, observer_height_m: -1 }, selection).ok).toBe(false);
    for (const key of ['ground_elevation_m', 'observer_height_m']) {
      const doc = { ...fixture };
      delete doc[key];
      const result = parseHorizonProfile(doc, selection);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.reason).toBe('terrain_data_unavailable');
    }
  });

  it.each([undefined, null, true, 1, 3, '2'])('rejects missing or incompatible schema %s', (format) => {
    expect(parseHorizonProfile({ ...fixture, format }, selection).ok).toBe(false);
  });

  it('requires a matching profile when height, coordinates, site or lander class changes', () => {
    expect(parseHorizonProfile(fixture, { ...selection, observerHeightM: 3 }).ok).toBe(false);
    expect(parseHorizonProfile(fixture, { ...selection, landerClass: 'small' }).ok).toBe(false);
    for (const site of [{ ...selection.site, latDeg: -84 }, { ...selection.site, lonDegEast: 31 }, { ...selection.site, id: 'other' }]) {
      expect(parseHorizonProfile(fixture, { ...selection, site }).ok).toBe(false);
    }
  });

  it('keeps invalid terrain unavailable rather than creating an implicit geometric result', () => {
    expect(parseHorizonProfile({ ...fixture, ground_elevation_m: null }, selection)).toMatchObject({
      ok: false, reason: 'terrain_data_unavailable',
    });
    expect(parseHorizonProfile({ ...fixture, resolution_m: 80 }, selection).ok).toBe(false);
    expect(parseHorizonProfile({ ...fixture, dem: { ...fixture.dem, resolution_m: null } }, selection).ok).toBe(false);
  });

  it('rejects broken arrays, partial flags and missing provenance', () => {
    for (const change of [{ valid: [1, 1, 1, 1] }, { partial: false }, { elevation_deg: [0, null, 0, 0] },
                          { n: 720 }, { dem: null }, { max_range_km: NaN }, { method: 'unknown' }]) {
      expect(parseHorizonProfile({ ...fixture, ...change }, selection).ok).toBe(false);
    }
  });

  it('makes each committed legacy profile explicitly unavailable until reproducibly migrated', () => {
    for (const name of ['shackleton_rim', 'peak_near_shackleton', 'malapert_massif', 'im2_mons_mouton']) {
      const doc = JSON.parse(fs.readFileSync(path.join(root, `data/horizon/${name}_medium.json`), 'utf8'));
      const result = parseHorizonProfile(doc, { site: { id: doc.site_id, latDeg: doc.lat_deg, lonDegEast: doc.lon_deg_east },
        landerClass: doc.lander_class, observerHeightM: doc.observer_height_m });
      if (doc.format === 1) {
        expect(result).toMatchObject({ ok: false, reason: 'terrain_data_unavailable' });
      } else {
        expect(doc.format).toBe(2);
        expect(result.ok).toBe(true);
      }
    }
  });
});

describe('fetchHorizon', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('fetches and parses a valid format-2 profile', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => fixture,
    }));
    const profile = await fetchHorizon('/', selection);
    expect(profile?.groundElevationM).toBe(1500.1234567890123);
  });

  it('returns null on 404 or legacy format-1 profiles', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 404 }));
    expect(await fetchHorizon('/', selection)).toBeNull();

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ ...fixture, format: 1 }),
    }));
    expect(await fetchHorizon('/', selection)).toBeNull();
  });
});
