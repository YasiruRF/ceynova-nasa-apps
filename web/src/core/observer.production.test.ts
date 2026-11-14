// Node builtins are confined to tests, following observer.test.ts.
// @ts-ignore
import * as fs from 'node:fs';
// @ts-ignore
import * as path from 'node:path';
// @ts-ignore
import * as childProcess from 'node:child_process';
import { expect, it } from 'vitest';
import { parseHorizonProfile } from '../data/horizon';
import { createGeometricHorizon, resolveObserverAltitudeM } from './observer';
import { skyOf } from './geometry';
import type { BodyName, EphemerisSample } from './types';

declare const __dirname: string;
const root = path.resolve(__dirname, '../../..');
const ids = ['shackleton_rim', 'peak_near_shackleton', 'malapert_massif', 'im2_mons_mouton', 'apollo11'];
const catalogue = JSON.parse(fs.readFileSync(path.join(root, 'data/sites.json'), 'utf8'));
const cases = ids.map((id) => {
  const entry = catalogue.find((s: { id: string }) => s.id === id);
  const site = { id, latDeg: entry.lat_deg, lonDegEast: entry.lon_deg_east };
  if (id === 'apollo11') return { site, horizon: createGeometricHorizon(site, 'medium', 2) };
  const doc = JSON.parse(fs.readFileSync(path.join(root, 'data', entry.horizon_files.medium), 'utf8'));
  const parsed = parseHorizonProfile(doc, { site, landerClass: 'medium', observerHeightM: 2 });
  if (!parsed.ok) throw new Error(parsed.detail);
  return { site, horizon: parsed.profile };
});

it('loads all four migrated observers without substituting geometric heights', () => {
  for (const { site, horizon } of cases) {
    const altitude = resolveObserverAltitudeM(site, horizon, 2);
    if (site.id === 'apollo11') expect(altitude).toBe(2); // explicit assumption
    else {
      expect(altitude).toBe(horizon.groundElevationM + 2);
      expect(horizon.resolutionM).toBe(20);
      expect(altitude).toBeGreaterThan(1000);
    }
  }
});

const python = [path.join(root, '.venv/Scripts/python.exe'), path.join(root, '.venv/bin/python')]
  .find((p: string) => fs.existsSync(p));
const kernels = ['naif0012.tls', 'pck00011.tpc', 'moon_de440_250416.tf', 'moon_assoc_me.tf', 'moon_pa_de440_200625.bpc', 'de440s.bsp'];
const haveSpice = Boolean(python && kernels.every((name) => fs.existsSync(path.join(root, 'data/kernels', name)))
  && childProcess.spawnSync(python, ['-c', 'import numpy, spiceypy'], { cwd: root }).status === 0);

it.skipIf(!haveSpice)('matches direct SPICE at migrated full-precision observer altitudes, both baseline epochs', () => {
  const script = String.raw`
import json, pathlib
import numpy as np
import spiceypy as sp
from pipeline import geometry as geo
from pipeline.kernel_check import META, repo_root_cwd
catalogue = json.loads(pathlib.Path('data/sites.json').read_text())
ids = ['shackleton_rim', 'peak_near_shackleton', 'malapert_massif', 'im2_mons_mouton', 'apollo11']
rows = []
with repo_root_cwd():
    sp.kclear()
    try:
        sp.furnsh(META)
        for date in ('2026-11-14T12:00:00', '2026-11-21T12:00:00'):
            et = sp.str2et(date)
            vectors = {b: geo.body_vector_moon_me(b, et) for b in ('sun', 'earth')}
            dist = float(np.linalg.norm(vectors['sun']))
            sample = dict(sunUnit=(vectors['sun'] / dist).tolist(), sunDistKm=dist, earthKm=vectors['earth'].tolist())
            for sid in ids:
                site = next(s for s in catalogue if s['id'] == sid)
                if sid == 'apollo11':
                    altitude = 2.0  # Explicit geometric assumption, not measured terrain.
                else:
                    profile = json.loads((pathlib.Path('data') / site['horizon_files']['medium']).read_text())
                    altitude = profile['ground_elevation_m'] + profile['observer_height_m']
                for body, radius in (('sun', geo.SUN_RADIUS_KM), ('earth', 6371.0)):
                    sky = geo.sky_of(vectors[body], site['lat_deg'], site['lon_deg_east'], altitude, radius)
                    rows.append(dict(id=sid, body=body, sample=sample, altitude=altitude, sky=sky))
        print(json.dumps(rows))
    finally:
        sp.kclear()
`;
  const rows: Array<{ id: string; body: BodyName; sample: EphemerisSample; altitude: number; sky: Record<string, number> }> =
    JSON.parse(childProcess.execFileSync(python, ['-B', '-c', script], { cwd: root, encoding: 'utf8', timeout: 20000 }));
  expect(rows).toHaveLength(20);
  for (const row of rows) {
    const { site, horizon } = cases.find((c) => c.site.id === row.id)!;
    const altitude = resolveObserverAltitudeM(site, horizon, 2);
    expect(altitude).toBe(row.altitude);
    const got = skyOf(row.body, row.sample, site, altitude);
    expect(Math.abs(((got.azDeg - row.sky.az_deg + 540) % 360) - 180)).toBeLessThan(1e-9);
    expect(Math.abs(got.elDeg - row.sky.el_deg)).toBeLessThan(1e-9);
    expect(Math.abs(got.angRadDeg - row.sky.angrad_deg)).toBeLessThan(1e-9);
    expect(Math.abs(got.distKm - row.sky.dist_km)).toBeLessThan(1e-7);
  }
});
