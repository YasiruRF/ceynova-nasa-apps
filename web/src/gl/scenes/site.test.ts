import { describe, expect, it } from 'vitest';
import { siteFrame, sitePositionKm } from '../../core/geometry';
import type { HorizonProfile } from '../../core/types';
import { createGeometricHorizon, resolveObserverAltitudeM } from '../../core/observer';
import { dot, length, sub } from '../math';
import {
  DEFAULT_SITE_VIEW,
  HORIZON_SAMPLES,
  MAX_FOV_DEG,
  MAX_PITCH_DEG,
  MIN_FOV_DEG,
  MIN_PITCH_DEG,
  clampSiteView,
  encodeHorizonRG16F,
  exaggeratedInputs,
  floatToHalf,
  placeCompassLabels,
  siteCamera,
  SiteScene,
} from './site';

describe('site renderer observer altitude', () => {
  it.each([1500, -1500])('preserves resolved altitude when loading a horizon at ground %f m', (groundElevationM) => {
    // Exercise the actual setters in the UI call order; no WebGL context is needed.
    const state = { sitePosKm: [0, 0, 0], loop: { invalidate: () => {} }, uploadHorizon: (_: HorizonProfile | null) => {} };
    Object.setPrototypeOf(state, SiteScene.prototype);
    const scene = state as unknown as SiteScene;
    const site = { id: 'height_regression', latDeg: -85, lonDegEast: 30, tier: 'terrain_20m' as const };
    const horizon = { ...createGeometricHorizon(site, 'medium', 2), groundElevationM, resolutionM: 20 };
    const altitude = resolveObserverAltitudeM(site, horizon, 2);
    scene.setSite(site, altitude);
    scene.setHorizon(horizon);
    expect(state.sitePosKm).toEqual(sitePositionKm(site.latDeg, site.lonDegEast, altitude));
    expect(state.sitePosKm).not.toEqual(sitePositionKm(site.latDeg, site.lonDegEast, 2));
    scene.setSite({ ...site, tier: 'geometric' }, 2);
    scene.setHorizon(null);
    expect(state.sitePosKm).toEqual(sitePositionKm(site.latDeg, site.lonDegEast, 2));
  });
});

describe('siteCamera', () => {
  it('aligns forward with north at yaw 0, east at yaw 90, and up with uSiteUp', () => {
    const frame = siteFrame(-89.68, -162.84);
    const pos = sitePositionKm(-89.68, -162.84, 2);

    const camN = siteCamera(pos, frame, { yawDeg: 0, pitchDeg: 0, fovDeg: 55 });
    expect(dot(camN.forward, frame.north)).toBeCloseTo(1, 6);
    expect(dot(camN.up, frame.up)).toBeCloseTo(1, 6);
    expect(dot(camN.right, frame.east)).toBeCloseTo(1, 6);

    const camE = siteCamera(pos, frame, { yawDeg: 90, pitchDeg: 0, fovDeg: 55 });
    expect(dot(camE.forward, frame.east)).toBeCloseTo(1, 6);
    expect(dot(camE.up, frame.up)).toBeCloseTo(1, 6);
    expect(dot(camE.right, frame.north)).toBeCloseTo(-1, 6);
  });

  it('tilts forward toward uSiteUp at positive pitch while keeping horizon level', () => {
    const frame = siteFrame(0, 0);
    const cam = siteCamera([1, 0, 0], frame, { yawDeg: 0, pitchDeg: 30, fovDeg: 55 });
    expect(dot(cam.forward, frame.up)).toBeCloseTo(Math.sin(Math.PI / 6), 6);
    // Camera right vector stays strictly horizontal (perpendicular to uSiteUp)
    expect(dot(cam.right, frame.up)).toBeCloseTo(0, 6);
  });
});

describe('clampSiteView', () => {
  it('wraps yaw into [0, 360) and clamps pitch and fov', () => {
    const v = clampSiteView({ yawDeg: -45, pitchDeg: 120, fovDeg: 5 });
    expect(v.yawDeg).toBe(315);
    expect(v.pitchDeg).toBe(MAX_PITCH_DEG);
    expect(v.fovDeg).toBe(MIN_FOV_DEG);

    const v2 = clampSiteView({ yawDeg: 405, pitchDeg: -90, fovDeg: 140 });
    expect(v2.yawDeg).toBe(45);
    expect(v2.pitchDeg).toBe(MIN_PITCH_DEG);
    expect(v2.fovDeg).toBe(MAX_FOV_DEG);
  });
});

describe('floatToHalf and encodeHorizonRG16F', () => {
  it('encodes 0, 1, -1, and typical lunar horizon elevations', () => {
    expect(floatToHalf(0)).toBe(0x0000);
    expect(floatToHalf(1)).toBe(0x3c00);
    expect(floatToHalf(-1)).toBe(0xbc00);
    expect(floatToHalf(2.5)).toBe(0x4100);
  });

  it('encodes a flat 0 deg valid horizon when profile is null (geometric)', () => {
    const packed = encodeHorizonRG16F(null);
    expect(packed.length).toBe(HORIZON_SAMPLES * 2);
    expect(packed[0]).toBe(floatToHalf(0));
    expect(packed[1]).toBe(floatToHalf(1));
    expect(packed[719 * 2]).toBe(floatToHalf(0));
    expect(packed[719 * 2 + 1]).toBe(floatToHalf(1));
  });

  it('packs elevationDeg and valid flags per azimuth', () => {
    const el = new Float32Array(HORIZON_SAMPLES).fill(2.5);
    const valid = new Uint8Array(HORIZON_SAMPLES).fill(1);
    el[10] = 999;
    valid[10] = 0;

    const profile: HorizonProfile = {
      siteId: 'test',
      landerClass: 'medium',
      latDeg: -89,
      lonDegEast: 0,
      groundElevationM: 1500,
      observerHeightM: 2,
      azStepDeg: 0.5,
      n: HORIZON_SAMPLES,
      elevationDeg: el,
      valid,
      partial: true,
      resolutionM: 20,
    };

    const packed = encodeHorizonRG16F(profile);
    expect(packed[0]).toBe(floatToHalf(2.5));
    expect(packed[1]).toBe(floatToHalf(1));
    expect(packed[10 * 2]).toBe(floatToHalf(0)); // invalid azimuths zeroed
    expect(packed[10 * 2 + 1]).toBe(floatToHalf(0));
  });
});

describe('exaggeratedInputs', () => {
  it('returns inputs unchanged when exag <= 1', () => {
    const inputs = {
      sunDir: [1, 0, 0] as [number, number, number],
      sunDistKm: 150_000_000,
      earthPosKm: [384_400, 0, 0] as [number, number, number],
      earthRot: [1, 0, 0, 0, 1, 0, 0, 0, 1],
      timeS: 0,
    };
    expect(exaggeratedInputs(inputs, [0, 0, -1737.4], 1)).toBe(inputs);
  });

  it('preserves topocentric direction while dividing distance from site by exag', () => {
    const sitePosKm: [number, number, number] = [0, 0, -1737.4];
    const inputs = {
      sunDir: [0.6, 0.8, 0] as [number, number, number],
      sunDistKm: 150_000_000,
      earthPosKm: [300_000, 200_000, 10_000] as [number, number, number],
      earthRot: [1, 0, 0, 0, 1, 0, 0, 0, 1],
      timeS: 0,
    };
    const exag = 6;
    const out = exaggeratedInputs(inputs, sitePosKm, exag);

    const origEarthRel = sub(inputs.earthPosKm, sitePosKm);
    const newEarthRel = sub(out.earthPosKm, sitePosKm);
    expect(length(newEarthRel)).toBeCloseTo(length(origEarthRel) / exag, 3);
    expect(dot(newEarthRel, origEarthRel) / (length(newEarthRel) * length(origEarthRel))).toBeCloseTo(1, 9);
  });
});

describe('placeCompassLabels', () => {
  it('places the looked-at cardinal direction near screen centre and hides the opposite', () => {
    const frame = siteFrame(-89.68, -162.84);
    const cam = siteCamera([0, 0, -1], frame, { ...DEFAULT_SITE_VIEW, yawDeg: 180, pitchDeg: 0 });
    const labels = placeCompassLabels(frame, cam, 16 / 9);
    const south = labels.find((l) => l.label === 'S')!;
    const north = labels.find((l) => l.label === 'N')!;
    expect(south.visible).toBe(true);
    expect(south.x).toBeCloseTo(0.5, 4);
    expect(south.y).toBeCloseTo(0.5, 4);
    expect(north.visible).toBe(false);
  });
});
