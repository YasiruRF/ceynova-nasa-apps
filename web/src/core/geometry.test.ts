// The web app has no Node types, and Vite refuses to import files outside web/, so the golden fixture from T1.3 (at the
// repository root) is read with Node's fs, as in src/core/ephemeris.test.ts (T2.1).
// @ts-ignore
import * as fs from 'node:fs';
// @ts-ignore
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  EARTH_DISK_RADIUS_KM,
  MOON_RADIUS_KM,
  SUN_RADIUS_KM,
  siteFrame,
  sitePositionKm,
  skyOf,
  type Vec3,
} from './geometry';
import type { EphemerisSample } from './types';

const DEG = Math.PI / 180;
const angDiff = (a: number, b: number): number => ((a - b + 180) % 360 + 360) % 360 - 180;
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** A sample whose Sun is out of the way, so a test can place Earth freely. */
const withEarth = (earthKm: Vec3): EphemerisSample => ({ sunUnit: [1, 0, 0], sunDistKm: 1.5e8, earthKm });
const site = (latDeg: number, lonDegEast: number) => ({ latDeg, lonDegEast });

describe('constants', () => {
  it('match CONTRACTS section 1 and the kernel', () => {
    expect(MOON_RADIUS_KM).toBe(1737.4);
    expect(SUN_RADIUS_KM).toBe(695_700); // pck00011.tpc, confirmed in T1.1 (not the 696000 first written in the contract)
    expect(EARTH_DISK_RADIUS_KM).toBe(6371); // mean radius, an assumption
  });
});

describe('siteFrame', () => {
  it('is the plain axes at latitude 0, longitude 0', () => {
    const f = siteFrame(0, 0);
    // toBeCloseTo, not toEqual: -sin(0) is negative zero, which toEqual treats as different from 0
    const near = (a: number[], b: number[]) => a.forEach((x, i) => expect(x).toBeCloseTo(b[i], 15));
    near(f.up, [1, 0, 0]);
    near(f.east, [0, 1, 0]);
    near(f.north, [0, 0, 1]);
  });

  it.each([
    [-89.77978, -156.36202],
    [0.67416, 23.47314],
    [45, 90],
    [-30, 180],
    [60, -120],
  ])('is orthonormal and right-handed at latitude %f, longitude %f', (lat, lon) => {
    const { up, east, north } = siteFrame(lat, lon);
    for (const v of [up, east, north]) expect(Math.hypot(...v)).toBeCloseTo(1, 14);
    expect(dot(up, east)).toBeCloseTo(0, 14);
    expect(dot(up, north)).toBeCloseTo(0, 14);
    expect(dot(east, north)).toBeCloseTo(0, 14);
    const e = cross(east, north); // east x north = up
    for (let i = 0; i < 3; i++) expect(e[i]).toBeCloseTo(up[i], 14);
  });

  it('stays finite and orthonormal at both poles', () => {
    for (const lat of [-90, 90]) {
      const { up, east, north } = siteFrame(lat, 37);
      for (const v of [up, east, north]) {
        expect(v.every(Number.isFinite)).toBe(true);
        expect(Math.hypot(...v)).toBeCloseTo(1, 14);
      }
      expect(dot(up, north)).toBeCloseTo(0, 14);
    }
  });
});

describe('sitePositionKm', () => {
  it('lies one Moon radius from the centre at height 0', () => {
    expect(Math.hypot(...sitePositionKm(-85, 30, 0))).toBeCloseTo(MOON_RADIUS_KM, 9);
  });

  it('adds the height in metres, converted to kilometres', () => {
    expect(Math.hypot(...sitePositionKm(12, -140, 2500))).toBeCloseTo(MOON_RADIUS_KM + 2.5, 9);
  });
});

describe('skyOf: simple cases with known answers', () => {
  it('puts a body straight overhead at 90 degrees elevation, at the right distance', () => {
    const s = skyOf('earth', withEarth([MOON_RADIUS_KM + 400_000, 0, 0]), site(0, 0), 0);
    expect(s.elDeg).toBeCloseTo(90, 9);
    expect(s.distKm).toBeCloseTo(400_000, 6);
  });

  // a body 400,000 km away along each compass direction, level with the site (in its tangent plane)
  it.each([
    ['north', [0, 0, 1], 0],
    ['east', [0, 1, 0], 90],
    ['south', [0, 0, -1], 180],
    ['west', [0, -1, 0], 270],
  ] as [string, Vec3, number][])('puts a body due %s at azimuth %f and elevation 0 (clockwise from north)', (_name, dir, az) => {
    const earth: Vec3 = [MOON_RADIUS_KM + 400_000 * 0, 400_000 * dir[1], 400_000 * dir[2]];
    earth[0] = MOON_RADIUS_KM; // same radial distance as the site: exactly in the tangent plane
    const s = skyOf('earth', withEarth(earth), site(0, 0), 0);
    expect(angDiff(s.azDeg, az)).toBeCloseTo(0, 9);
    expect(s.elDeg).toBeCloseTo(0, 9);
  });

  it('reports azimuth in 0 to 360, never negative', () => {
    const s = skyOf('earth', withEarth([MOON_RADIUS_KM, -400_000, 0]), site(0, 0), 0); // due west
    expect(s.azDeg).toBeGreaterThanOrEqual(0);
    expect(s.azDeg).toBeLessThan(360);
    expect(s.azDeg).toBeCloseTo(270, 9);
  });

  it('sees the Sun on the polar axis at the site latitude as elevation = latitude, due north', () => {
    // Sun far along +Z: from latitude 45 north it stands 45 degrees up (to within the 0.001 degree Sun parallax), due north
    const s = skyOf('sun', { sunUnit: [0, 0, 1], sunDistKm: 1.5e8, earthKm: [0, 0, 4e5] }, site(45, 0), 0);
    expect(s.elDeg).toBeCloseTo(45, 2);
    expect(s.azDeg).toBeCloseTo(0, 2);
  });

  it('sees a Sun on the +X axis from longitude 90 east on the equator toward the west, on the horizon', () => {
    const s = skyOf('sun', { sunUnit: [1, 0, 0], sunDistKm: 1.5e8, earthKm: [0, 0, 4e5] }, site(0, 90), 0);
    expect(s.azDeg).toBeCloseTo(270, 2);
    expect(Math.abs(s.elDeg)).toBeLessThan(0.001);
  });

  it('uses the Sun radius 695700 km and the Earth disc radius 6371 km for angular radius', () => {
    const sun = skyOf('sun', { sunUnit: [0, 0, 1], sunDistKm: 1.5e8, earthKm: [0, 0, 4e5] }, site(45, 0), 0);
    expect(sun.angRadDeg).toBeCloseTo(Math.asin(SUN_RADIUS_KM / sun.distKm) / DEG, 12);
    const earth = skyOf('earth', withEarth([MOON_RADIUS_KM + 400_000, 0, 0]), site(0, 0), 0);
    expect(earth.angRadDeg).toBeCloseTo(Math.asin(6371 / 400_000) / DEG, 12);
  });

  it('builds the Sun position as distance times unit vector', () => {
    const s = skyOf('sun', { sunUnit: [0, 0, 1], sunDistKm: 2e8, earthKm: [0, 0, 4e5] }, site(0, 0), 0);
    expect(s.distKm).toBeCloseTo(Math.hypot(2e8, MOON_RADIUS_KM), 3); // from the site at (R, 0, 0) to (0, 0, 2e8)
  });
});

describe('skyOf: parallax and height', () => {
  it('subtracts the site position: Earth over the +X limb is below the horizon of a site on the +Y limb, by the parallax', () => {
    // seen from the Moon's centre this Earth is 90 degrees from the +Y site's zenith; from the site it is a little below the horizon
    const earth: Vec3 = [400_000, 0, 0];
    const s = skyOf('earth', withEarth(earth), site(0, 90), 0);
    const dist = Math.hypot(400_000, MOON_RADIUS_KM);
    expect(s.elDeg).toBeCloseTo(-Math.asin(MOON_RADIUS_KM / dist) / DEG, 9);
    expect(s.elDeg).toBeLessThan(-0.24); // about 0.25 degrees, the size of the effect the contract describes (up to 0.26)
    expect(s.distKm).toBeCloseTo(dist, 6);
  });

  it('shortens the distance by the observer height when the body is overhead', () => {
    const earth: Vec3 = [MOON_RADIUS_KM + 10_000, 0, 0];
    const low = skyOf('earth', withEarth(earth), site(0, 0), 0);
    const high = skyOf('earth', withEarth(earth), site(0, 0), 1000);
    expect(low.distKm - high.distKm).toBeCloseTo(1, 9); // 1000 m is 1 km
  });
});

describe('skyOf: poles and failures', () => {
  it('uses the longitude as the reference meridian at the south pole (azimuth 0 along it)', () => {
    // At latitude -90 the site is at (0, 0, -R) and its "up" points toward -Z. A body far along +X lies along the 0 degree
    // meridian (azimuth 0). It is at height z = 0, which is one Moon radius ABOVE the pole in +Z, i.e. below the site's horizon
    // (whose up is -Z), by exactly the parallax angle.
    const s = skyOf('earth', withEarth([400_000, 0, 0]), site(-90, 0), 0);
    expect(Number.isFinite(s.azDeg)).toBe(true);
    expect(angDiff(s.azDeg, 0)).toBeCloseTo(0, 6);
    expect(s.elDeg).toBeCloseTo(-Math.asin(MOON_RADIUS_KM / Math.hypot(400_000, MOON_RADIUS_KM)) / DEG, 9);
    const east = skyOf('earth', withEarth([0, 400_000, 0]), site(-90, 0), 0); // along +Y, 90 degrees east of the reference meridian
    expect(angDiff(east.azDeg, 90)).toBeCloseTo(0, 6);
  });

  it('puts a body straight overhead at the pole at 90 degrees', () => {
    const s = skyOf('earth', withEarth([0, 0, -(MOON_RADIUS_KM + 400_000)]), site(-90, 0), 0);
    expect(s.elDeg).toBeCloseTo(90, 9);
  });

  it('throws when the body is inside its own radius (rather than returning NaN)', () => {
    expect(() => skyOf('earth', withEarth([MOON_RADIUS_KM + 5000, 0, 0]), site(0, 0), 0)).toThrow(RangeError);
    expect(() => skyOf('sun', { sunUnit: [0, 0, 1], sunDistKm: 1e5, earthKm: [0, 0, 4e5] }, site(0, 0), 0)).toThrow(RangeError);
  });

  it('throws for a non-finite latitude, longitude or height', () => {
    const e = withEarth([MOON_RADIUS_KM + 400_000, 0, 0]);
    expect(() => skyOf('earth', e, site(NaN, 0), 0)).toThrow(RangeError);
    expect(() => skyOf('earth', e, site(0, Infinity), 0)).toThrow(RangeError);
    expect(() => skyOf('earth', e, site(0, 0), NaN)).toThrow(RangeError);
  });
});

interface SkyRow {
  az_deg: number;
  el_deg: number;
  dist_km: number;
  angrad_deg: number;
}
interface GoldenEpoch {
  utc: string;
  t_ms: number;
  sun_unit: Vec3;
  sun_dist_km: number;
  earth_km: Vec3;
  sites: Record<string, { sun: SkyRow; earth: SkyRow }>;
}
interface GoldenSite {
  lat_deg: number;
  lon_deg_east: number;
  height_m: number;
}
interface Golden {
  radii_km: { sun: number; earth_disk: number; moon_sphere: number };
  sites: Record<string, GoldenSite>;
  epochs: GoldenEpoch[];
}
declare const __dirname: string;
const golden = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../../tests/fixtures/ephemeris_golden.json'), 'utf8')) as Golden;

describe('golden fixture from T1.3 (direct SPICE values)', () => {
  it('has 20 epochs and the three fixture sites', () => {
    expect(golden.epochs).toHaveLength(20);
    expect(Object.keys(golden.sites).sort()).toEqual(['apollo11', 'im1_odysseus', 'site04_rim_point']);
  });

  it('uses the same radii as this module', () => {
    expect(golden.radii_km.sun).toBe(SUN_RADIUS_KM);
    expect(golden.radii_km.earth_disk).toBe(EARTH_DISK_RADIUS_KM);
    expect(golden.radii_km.moon_sphere).toBe(MOON_RADIUS_KM);
  });

  const compare = (azElTolDeg: number, angRadTolDeg: number, distTolKm: number): number => {
    let checked = 0;
    for (const e of golden.epochs) {
      const sample: EphemerisSample = { sunUnit: e.sun_unit, sunDistKm: e.sun_dist_km, earthKm: e.earth_km };
      for (const [id, s] of Object.entries(golden.sites)) {
        for (const body of ['sun', 'earth'] as const) {
          const want = e.sites[id][body];
          const got = skyOf(body, sample, { latDeg: s.lat_deg, lonDegEast: s.lon_deg_east }, s.height_m);
          expect(Math.abs(angDiff(got.azDeg, want.az_deg)), `${e.utc} ${id} ${body} azimuth`).toBeLessThan(azElTolDeg);
          expect(Math.abs(got.elDeg - want.el_deg), `${e.utc} ${id} ${body} elevation`).toBeLessThan(azElTolDeg);
          expect(Math.abs(got.angRadDeg - want.angrad_deg), `${e.utc} ${id} ${body} angular radius`).toBeLessThan(angRadTolDeg);
          expect(Math.abs(got.distKm - want.dist_km), `${e.utc} ${id} ${body} distance`).toBeLessThan(distTolKm);
          checked++;
        }
      }
    }
    return checked;
  };

  it('matches within 0.001 degrees for all three sites, both bodies, all 20 epochs (the T2.2 done-when line)', () => {
    expect(compare(0.001, 0.001, 0.01)).toBe(20 * 3 * 2);
  });

  it('in fact matches to better than a millionth of a degree (the Python and TypeScript maths are the same)', () => {
    expect(compare(1e-6, 1e-6, 1e-5)).toBe(20 * 3 * 2);
  });

  it('covers a real polar site, an equatorial site and a mid-latitude site', () => {
    const lats = Object.values(golden.sites).map((s) => s.lat_deg).sort((a, b) => a - b);
    expect(lats[0]).toBeLessThan(-89);
    expect(Math.abs(lats[1] - -80.13)).toBeLessThan(1e-9);
    expect(lats[2]).toBeCloseTo(0.67416, 5);
  });
});
