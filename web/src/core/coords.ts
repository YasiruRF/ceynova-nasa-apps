/**
 * Custom coordinate input (Part05 "Custom coordinates", CONTRACTS section 1).
 * Latitude and longitude in degrees, east-positive, longitude -180..180. Accepts a pasted
 * "−85.3, 31.2" (Unicode minus signs, degree signs, comma, semicolon or space between the two).
 */

import { POLE_WARNING_DEG, TERRAIN_NORTH_LIMIT_DEG } from './config';

export type ParsedCoords =
  | { ok: true; latDeg: number; lonDegEast: number }
  | { ok: false; message: string };

const NUMBER = /^[+-]?(\d+(\.\d*)?|\.\d+)$/;

function cleanNumber(s: string): string {
  return s
    .trim()
    .replace(/[−‒–—﹣－]/g, '-') // Unicode minus and dashes -> ASCII minus
    .replace(/[°º˚]$/, '')
    .trim();
}

/** Parses one latitude and one longitude, as typed or pasted. */
export function parseLatLon(latText: string, lonText: string): ParsedCoords {
  const lat = cleanNumber(latText);
  const lon = cleanNumber(lonText);
  if (!NUMBER.test(lat)) return { ok: false, message: 'Latitude must be a number in degrees, for example −85.3.' };
  if (!NUMBER.test(lon)) return { ok: false, message: 'Longitude must be a number in degrees east, for example 31.2.' };
  const latDeg = Number(lat);
  const lonDegEast = Number(lon);
  if (latDeg < -90 || latDeg > 90) return { ok: false, message: 'Latitude must be between −90 and 90 degrees.' };
  if (lonDegEast < -180 || lonDegEast > 180) {
    return { ok: false, message: 'Longitude must be between −180 and 180 degrees, east-positive.' };
  }
  return { ok: true, latDeg, lonDegEast };
}

/** Parses a pasted pair such as "−85.3, 31.2" or "-85.3 31.2". Letters such as S or E are not accepted. */
export function parsePastedPair(text: string): ParsedCoords {
  const parts = text.trim().split(/\s*[,;]\s*|\s+/).filter((p) => p.length > 0);
  if (parts.length !== 2) {
    return { ok: false, message: 'Paste two numbers, latitude then longitude east, for example "−85.3, 31.2".' };
  }
  return parseLatLon(parts[0], parts[1]);
}

/** True within POLE_WARNING_DEG of either pole, where azimuth becomes unstable (Part05). */
export function nearPole(latDeg: number): boolean {
  return Math.abs(latDeg) >= 90 - POLE_WARNING_DEG;
}

/** The warning text for a point near a pole: azimuth is measured from the meridian of the entered longitude. */
export function poleWarning(latDeg: number, lonDegEast: number): string | null {
  if (!nearPole(latDeg)) return null;
  return `Within ${POLE_WARNING_DEG}° of the pole, azimuth changes very fast. Azimuth here is measured from the meridian of the longitude you entered (${lonDegEast}° E).`;
}

/** Custom points are terrain-aware only south of TERRAIN_NORTH_LIMIT_DEG (80°S); elsewhere geometric (Part05). */
export function insideTerrainCoverage(latDeg: number): boolean {
  return latDeg <= TERRAIN_NORTH_LIMIT_DEG;
}
