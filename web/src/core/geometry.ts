import type { BodyName, EphemerisSample, Site, Sky } from './types';

/**
 * Sun and Earth as seen from a point on the Moon's surface (docs/CONTRACTS.md section 1).
 *
 * Frame: every vector is in MOON_ME, origin at the Moon's centre, kilometres. +Z is the mean polar axis (north),
 * +X points through latitude 0, longitude 0, +Y through longitude +90 degrees east.
 * Latitude is planetocentric degrees (south negative). Longitude is east-positive, -180..180.
 * Azimuth is clockwise from local north (north 0, east 90, south 180, west 270), range 0 to 360.
 * Elevation is degrees above the local horizontal plane. "Up" is radial: the Moon is a sphere of radius 1737.4 km.
 *
 * Pure functions, no DOM, no network. The same maths as pipeline/geometry.py, which produced the golden fixture.
 */

export type Vec3 = [number, number, number];

/** Moon radius, km (CONTRACTS section 1; matches pck00011.tpc). */
export const MOON_RADIUS_KM = 1737.4;
/** Sun radius, km: 695700 from pck00011.tpc (CONTRACTS section 1, confirmed in T1.1). */
export const SUN_RADIUS_KM = 695_700;
/** Radius used to draw Earth's disc, km: the mean radius, an ASSUMPTION (CONTRACTS section 1). Label it as such in the UI. */
export const EARTH_DISK_RADIUS_KM = 6371;

const DEG = Math.PI / 180;

export interface SiteFrame {
  /** Unit vector straight up (radial), MOON_ME. */
  up: Vec3;
  /** Unit vector toward local east, MOON_ME. */
  east: Vec3;
  /** Unit vector toward local north, MOON_ME. */
  north: Vec3;
}

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const norm = (a: Vec3): number => Math.hypot(a[0], a[1], a[2]);

/**
 * Local up, east and north in MOON_ME for a site (CONTRACTS section 1):
 *   up    = ( cos(lat) cos(lon),  cos(lat) sin(lon),  sin(lat))
 *   east  = (-sin(lon),           cos(lon),           0       )
 *   north = (-sin(lat) cos(lon), -sin(lat) sin(lon),  cos(lat))
 *
 * At a pole azimuth has no natural zero, so the longitude given is the reference meridian: azimuth 0 points along it.
 */
export function siteFrame(latDeg: number, lonDegEast: number): SiteFrame {
  const phi = latDeg * DEG;
  const lam = lonDegEast * DEG;
  const sinPhi = Math.sin(phi);
  const cosPhi = Math.cos(phi);
  const sinLam = Math.sin(lam);
  const cosLam = Math.cos(lam);
  return {
    up: [cosPhi * cosLam, cosPhi * sinLam, sinPhi],
    east: [-sinLam, cosLam, 0],
    north: [-sinPhi * cosLam, -sinPhi * sinLam, cosPhi],
  };
}

/** Site position, km, MOON_ME: (R + h / 1000) * up, where h is the height above the 1737.4 km sphere in metres. */
export function sitePositionKm(latDeg: number, lonDegEast: number, heightM: number): Vec3 {
  const { up } = siteFrame(latDeg, lonDegEast);
  const r = MOON_RADIUS_KM + heightM / 1000;
  return [r * up[0], r * up[1], r * up[2]];
}

/**
 * Where a body is in the sky of a site (CONTRACTS section 1):
 *   v      = r_body - r_site                  (km, MOON_ME; subtracting r_site is what gives parallax, up to 0.26 degrees for Earth)
 *   az     = atan2(v . east, v . north) mod 360
 *   el     = asin(v . up / |v|)
 *   angrad = asin(bodyRadius / |v|)
 *
 * The Sun's position is sunDistKm * sunUnit; Earth's is earthKm. `heightM` is the observer's height above the 1737.4 km
 * sphere in metres: for terrain this is ground elevation PLUS height above ground,
 * resolved from the matching horizon by core/observer.ts. Throws RangeError for
 * a non-finite input or a body at or inside its own radius.
 */
export function skyOf(body: BodyName, sample: EphemerisSample, site: Pick<Site, 'latDeg' | 'lonDegEast'>, heightM: number): Sky {
  if (![site.latDeg, site.lonDegEast, heightM].every(Number.isFinite)) {
    throw new RangeError('latitude, longitude and height must be finite numbers');
  }
  const rBody: Vec3 =
    body === 'sun'
      ? [sample.sunUnit[0] * sample.sunDistKm, sample.sunUnit[1] * sample.sunDistKm, sample.sunUnit[2] * sample.sunDistKm]
      : sample.earthKm;
  const radiusKm = body === 'sun' ? SUN_RADIUS_KM : EARTH_DISK_RADIUS_KM;

  const frame = siteFrame(site.latDeg, site.lonDegEast);
  const v = sub(rBody, sitePositionKm(site.latDeg, site.lonDegEast, heightM));
  const distKm = norm(v);
  if (!Number.isFinite(distKm) || distKm <= radiusKm) {
    throw new RangeError(`the ${body} is not outside its own radius as seen from this site`);
  }

  const azRaw = Math.atan2(dot(v, frame.east), dot(v, frame.north)) / DEG;
  const sinEl = Math.min(1, Math.max(-1, dot(v, frame.up) / distKm)); // rounding can push the ratio a hair past 1
  return {
    azDeg: ((azRaw % 360) + 360) % 360,
    elDeg: Math.asin(sinEl) / DEG,
    angRadDeg: Math.asin(radiusKm / distKm) / DEG,
    distKm,
  };
}
