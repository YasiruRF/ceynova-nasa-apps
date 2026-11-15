import { describe, expect, it } from 'vitest';
import catalogue from '../../../../data/sites.json';
import { parseSites } from '../../data/sites';
import { dot } from '../math';
import {
  DEFAULT_ORBIT,
  clampOrbit,
  easeOut,
  frameInputsFromSample,
  latLonFromUnit,
  mixOrbit,
  orbitCamera,
  raycastMoon,
  systemViewpoint,
  placePins,
  unitFromLatLon,
  visibleLabels,
  type PinPlacement,
} from './moon';

const sites = parseSites(catalogue);

describe('orbit camera', () => {
  it('default view is neutral: over the near-side centre, north up, looking at the Moon centre', () => {
    const cam = orbitCamera(DEFAULT_ORBIT);
    expect(cam.pos[0]).toBeCloseTo(DEFAULT_ORBIT.distance);
    expect(cam.pos[1]).toBeCloseTo(0);
    expect(cam.pos[2]).toBeCloseTo(0);
    expect(cam.forward).toEqual([-1, 0, 0]);
    expect(cam.up[2]).toBeCloseTo(1);
    expect(cam.right[1]).toBeCloseTo(1); // east is to the right
  });

  it('clamps latitude and distance and wraps longitude', () => {
    expect(clampOrbit({ lonDeg: 190, latDeg: 99, distance: 0.2 })).toEqual({ lonDeg: -170, latDeg: 85, distance: 1.35 });
  });

  it('blends the short way round in longitude', () => {
    const mid = mixOrbit({ lonDeg: 170, latDeg: 0, distance: 3 }, { lonDeg: -170, latDeg: 10, distance: 2 }, 0.5);
    expect(mid.lonDeg).toBeCloseTo(180);
    expect(mid.latDeg).toBeCloseTo(5);
    expect(mid.distance).toBeCloseTo(2.5);
  });

  it('eases from 0 to exactly 1', () => {
    expect(easeOut(0)).toBe(0);
    expect(easeOut(1)).toBe(1);
    expect(easeOut(0.3)).toBeGreaterThan(0.8);
  });
});

describe('terminator follows the Sun direction from the clock', () => {
  const sample = {
    sunUnit: [0.6, -0.64, 0.48] as [number, number, number],
    sunDistKm: 148_000_000,
    earthKm: [380_000, 20_000, -5_000] as [number, number, number],
  };

  it('passes the ephemeris Sun direction to the renderer unchanged', () => {
    const f = frameInputsFromSample(sample, 12);
    expect(f.sunDir).toEqual(sample.sunUnit);
    expect(f.earthPosKm).toEqual(sample.earthKm);
    expect(f.sunDistKm).toBe(sample.sunDistKm);
  });

  it('puts the Sun overhead at the sub-solar point and on the horizon 90 degrees away', () => {
    const f = frameInputsFromSample(sample, 0);
    const sub = latLonFromUnit(f.sunDir);
    expect(dot(unitFromLatLon(sub.latDeg, sub.lonDegEast), f.sunDir)).toBeCloseTo(1, 9);
    // The equator point 90 degrees of longitude away is always 90 degrees from the sub-solar point.
    expect(dot(unitFromLatLon(0, sub.lonDegEast + 90), f.sunDir)).toBeCloseTo(0, 9);
  });
});

describe('pins', () => {
  const cam = orbitCamera(DEFAULT_ORBIT);

  it('has exactly one pin per catalogue site, in order', () => {
    expect(placePins(sites, cam, 16 / 9).map((p) => p.id)).toEqual(
      (catalogue as Array<{ id: string }>).map((c) => c.id),
    );
  });

  it('puts the point under the camera at the centre of the frame', () => {
    const [p] = placePins([{ id: 'c', latDeg: 0, lonDegEast: 0 }], cam, 1.5);
    expect(p.x).toBeCloseTo(0.5);
    expect(p.y).toBeCloseTo(0.5);
    expect(p.visible).toBe(true);
    expect(p.depth).toBeCloseTo(DEFAULT_ORBIT.distance - 1);
  });

  it('places east to the right and north up', () => {
    const [e, n] = placePins(
      [
        { id: 'e', latDeg: 0, lonDegEast: 30 },
        { id: 'n', latDeg: 30, lonDegEast: 0 },
      ],
      cam,
      1.5,
    );
    expect(e.x).toBeGreaterThan(0.5);
    expect(e.y).toBeCloseTo(0.5);
    expect(n.y).toBeLessThan(0.5);
    expect(n.x).toBeCloseTo(0.5);
  });

  it('hides pins on the far side, including Chang\'e-4 from the default view', () => {
    const [far] = placePins([{ id: 'f', latDeg: 0, lonDegEast: 180 }], cam, 1.5);
    expect(far.visible).toBe(false);
    const placed = placePins(sites, cam, 16 / 9);
    expect(placed.find((p) => p.id === 'change4')!.visible).toBe(false);
    expect(placed.find((p) => p.id === 'apollo11')!.visible).toBe(true);
  });

  it('hides a pin just beyond the limb even though it is in front of the Moon centre', () => {
    // From 3.4 radii the limb is at acos(1 / 3.4), about 72.9 degrees from the sub-camera point.
    const [inside, beyond] = placePins(
      [
        { id: 'a', latDeg: 0, lonDegEast: 72 },
        { id: 'b', latDeg: 0, lonDegEast: 74 },
      ],
      cam,
      1.5,
    );
    expect(inside.visible).toBe(true);
    expect(beyond.visible).toBe(false);
  });
});

describe('label culling', () => {
  const pin = (id: string, x: number, y: number, depth: number): PinPlacement => ({ id, x, y, depth, visible: true });

  it('keeps the nearer of two overlapping labels', () => {
    const shown = visibleLabels([pin('far', 0.5, 0.5, 3), pin('near', 0.51, 0.5, 2)], 1000, 600, null);
    expect([...shown]).toEqual(['near']);
  });

  it('always keeps the selected pin', () => {
    const shown = visibleLabels([pin('far', 0.5, 0.5, 3), pin('near', 0.51, 0.5, 2)], 1000, 600, 'far');
    expect(shown.has('far')).toBe(true);
    expect(shown.has('near')).toBe(false);
  });

  it('keeps labels that are far apart and drops hidden pins', () => {
    const hidden = { ...pin('h', 0.9, 0.9, 1), visible: false };
    const shown = visibleLabels([pin('a', 0.1, 0.1, 3), pin('b', 0.8, 0.8, 2), hidden], 1000, 600, null);
    expect([...shown].sort()).toEqual(['a', 'b']);
  });
});

describe('systemViewpoint', () => {
  it('looks along the normal of the Moon, Earth and Sun plane, with north up', () => {
    // Earth along +x, Sun along +y: the plane's normal is +z (the north pole).
    const v = systemViewpoint([1, 0, 0], [0, 1, 0]);
    expect(v.latDeg).toBeCloseTo(70, 6); // capped so the camera is not exactly over the pole
    const w = systemViewpoint([1, 0, 0], [0, 0.6, 0.8]);
    expect(w.latDeg).toBeLessThanOrEqual(70);
    const flipped = systemViewpoint([0, 1, 0], [1, 0, 0]); // normal points south: flipped to the north
    expect(flipped.latDeg).toBeGreaterThan(0);
  });
  it('falls back to a fixed high view when Earth and the Sun are in line', () => {
    expect(systemViewpoint([1, 0, 0], [1, 0, 0]).latDeg).toBe(60);
    expect(systemViewpoint([1, 0, 0], [-1, 0, 0]).latDeg).toBe(60);
  });
});

describe('orbitCamera with a focus', () => {
  it('looks at the focus point from the same distance', () => {
    const cam = orbitCamera({ lonDeg: 0, latDeg: 0, distance: 10 }, [0, 5, 0]);
    expect(cam.pos[0]).toBeCloseTo(10);
    expect(cam.pos[1]).toBeCloseTo(5);
    expect(dot(cam.forward, [-1, 0, 0])).toBeCloseTo(1);
  });
  it('defaults to the Moon centre', () => {
    const cam = orbitCamera({ lonDeg: 90, latDeg: 0, distance: 4 });
    expect(cam.pos[1]).toBeCloseTo(4);
    expect(dot(cam.forward, [0, -1, 0])).toBeCloseTo(1);
  });
});

describe('raycastMoon', () => {
  const cam = orbitCamera(DEFAULT_ORBIT);

  it('hits (0°, 0°) at the centre of the screen and misses outside the limb', () => {
    const center = raycastMoon(cam, 0, 0, 16 / 9);
    expect(center).not.toBeNull();
    expect(center!.latDeg).toBeCloseTo(0, 5);
    expect(center!.lonDegEast).toBeCloseTo(0, 5);

    expect(raycastMoon(cam, 0.95, 0.95, 16 / 9)).toBeNull();
  });

  it('hits northern latitudes above centre and eastern longitudes to the right', () => {
    const north = raycastMoon(cam, 0, 0.35, 1);
    const east = raycastMoon(cam, 0.35, 0, 1);
    expect(north!.latDeg).toBeGreaterThan(10);
    expect(east!.lonDegEast).toBeGreaterThan(10);
  });
});
