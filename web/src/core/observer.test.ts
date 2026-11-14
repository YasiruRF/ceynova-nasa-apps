// Node builtins are used only in tests, as in geometry.test.ts.
// @ts-ignore
import * as fs from 'node:fs';
// @ts-ignore
import * as path from 'node:path';
// @ts-ignore
import * as childProcess from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { createGeometricHorizon, resolveObserverAltitudeM } from './observer';
import { MOON_RADIUS_KM, skyOf } from './geometry';
import type { EphemerisSample } from './types';

const site = { id: 'synthetic_height_site', latDeg: 0, lonDegEast: 0 };
const terrain = (groundElevationM: number) => ({
  ...createGeometricHorizon(site, 'medium', 2), groundElevationM, resolutionM: 20,
});

describe('one observer height convention', () => {
  it.each([[1500, 1502], [-1500, -1498]])('resolves hypothetical ground %f to total %f m', (ground, total) => {
    expect(resolveObserverAltitudeM(site, terrain(ground), 2)).toBe(total);
  });

  it.each([undefined, null, true, false, '1500', NaN, Infinity, -Infinity])('rejects invalid height %s', (value) => {
    for (const key of ['groundElevationM', 'observerHeightM'] as const) {
      expect(() => resolveObserverAltitudeM(site, { ...terrain(1500), [key]: value } as any, 2)).toThrow();
    }
    expect(() => resolveObserverAltitudeM(site, terrain(1500), value as number)).toThrow();
  });

  it('rejects negative observer heights and a nonfinite sum', () => {
    expect(() => resolveObserverAltitudeM(site, { ...terrain(1500), observerHeightM: -1 }, -1)).toThrow();
    expect(() => createGeometricHorizon(site, 'medium', -1)).toThrow();
    expect(() => resolveObserverAltitudeM(site, { ...terrain(1e308), observerHeightM: 1e308 }, 1e308)).toThrow();
  });

  it('requires matching site, coordinates and selected height', () => {
    const horizon = terrain(1500);
    expect(() => resolveObserverAltitudeM({ ...site, id: 'another' }, horizon, 2)).toThrow(/matching horizon/);
    expect(() => resolveObserverAltitudeM({ ...site, latDeg: 1 }, horizon, 2)).toThrow(/matching horizon/);
    expect(() => resolveObserverAltitudeM({ ...site, lonDegEast: 1 }, horizon, 2)).toThrow(/matching horizon/);
    expect(() => resolveObserverAltitudeM(site, horizon, 3)).toThrow(/matching horizon/);
  });

  it('constructs explicit geometric fallback with zero ground and flat horizon', () => {
    const horizon = createGeometricHorizon(site, 'medium', 2);
    expect(horizon.resolutionM).toBeNull(); // existing geometric fidelity convention
    expect(horizon.groundElevationM).toBe(0);
    expect(Array.from(horizon.elevationDeg).every((x) => x === 0)).toBe(true);
    expect(Array.from(horizon.valid).every((x) => x === 1)).toBe(true);
    expect(resolveObserverAltitudeM(site, horizon, 2)).toBe(2);
    expect(() => resolveObserverAltitudeM(site, { ...horizon, groundElevationM: 1500 }, 2)).toThrow(/zero ground/);
  });

  it('passes total altitude to geometry once, without losing or double-counting ground', () => {
    const sample: EphemerisSample = { sunUnit: [1, 0, 0], sunDistKm: 1.5e8, earthKm: [MOON_RADIUS_KM + 400000, 0, 0] };
    const altitudeM = resolveObserverAltitudeM(site, terrain(1500), 2);
    const sky = skyOf('earth', sample, site, altitudeM);
    expect(sky.distKm).toBeCloseTo(400000 - 1.502, 9);
    expect(sky.distKm).not.toBe(skyOf('earth', sample, site, 2).distKm);
    expect(sky.distKm).not.toBe(skyOf('earth', sample, site, 3002).distKm);
  });
});

declare const __dirname: string;
const root = path.resolve(__dirname, '../../..');
const pythonCandidates = [path.join(root, '.venv/Scripts/python.exe'), path.join(root, '.venv/bin/python')];
const python = pythonCandidates.find((p: string) => fs.existsSync(p));
const kernels = ['naif0012.tls', 'pck00011.tpc', 'moon_de440_250416.tf', 'moon_assoc_me.tf', 'moon_pa_de440_200625.bpc', 'de440s.bsp'];
const haveKernels = kernels.every((name) => fs.existsSync(path.join(root, 'data/kernels', name)));
const haveSpice = Boolean(python && haveKernels && childProcess.spawnSync(python, ['-c',
  'import importlib.util; raise SystemExit(0 if all(importlib.util.find_spec(x) for x in ("numpy", "spiceypy")) else 1)',
], { cwd: root }).status === 0);

it.skipIf(!haveSpice)('matches direct SPICE at declared nonzero total altitudes (requires local kernels and Python SPICE)', () => {
  // Ground values are hypothetical; this verifies geometry integration, NOT real terrain or its datum.
  const script = String.raw`
import json
import spiceypy as sp
from pipeline import geometry as geo
from pipeline.kernel_check import META, repo_root_cwd
with repo_root_cwd():
    sp.kclear()
    try:
        sp.furnsh(META)
        et = sp.str2et('2026-11-14T12:00:00')
        sun = geo.body_vector_moon_me('sun', et)
        earth = geo.body_vector_moon_me('earth', et)
        import numpy as np
        distance = float(np.linalg.norm(sun))
        sample = dict(sunUnit=(sun / distance).tolist(), sunDistKm=distance, earthKm=earth.tolist())
        rows = []
        for ground in (1500.0, -1500.0):
            for body, vector, radius in (('sun', sun, geo.SUN_RADIUS_KM), ('earth', earth, 6371.0)):
                rows.append(dict(ground=ground, body=body, sky=geo.sky_of(vector, 0.0, 0.0, ground + 2.0, radius)))
        print(json.dumps(dict(sample=sample, rows=rows)))
    finally:
        sp.kclear()
`;
  const reference = JSON.parse(childProcess.execFileSync(python, ['-B', '-c', script], { cwd: root, encoding: 'utf8', timeout: 20000 }));
  for (const row of reference.rows) {
    const altitudeM = resolveObserverAltitudeM(site, terrain(row.ground), 2);
    const got = skyOf(row.body, reference.sample, site, altitudeM);
    const azDifference = ((got.azDeg - row.sky.az_deg + 540) % 360) - 180;
    expect(Math.abs(azDifference)).toBeLessThan(1e-9);
    expect(Math.abs(got.elDeg - row.sky.el_deg)).toBeLessThan(1e-9);
    expect(Math.abs(got.angRadDeg - row.sky.angrad_deg)).toBeLessThan(1e-9);
    expect(Math.abs(got.distKm - row.sky.dist_km)).toBeLessThan(1e-7);
  }
});
