import { POLE_WARNING_DEG } from '../../core/config';

/**
 * Parsing of a typed or pasted custom point (T3.9). East longitude is positive (CONTRACTS section 1).
 * Accepts "-89.54, 129.2", "89.54 S 129.2 E", "89.54°S, 230.8°W" and the Unicode minus sign.
 * Pure text handling: nothing here is science.
 */

export interface Coords {
  latDeg: number;
  lonDegEast: number;
}

export type CoordParse =
  | { ok: true; coords: Coords; poleWarning: boolean }
  | { ok: false; error: string };

const TOKEN = /([+\-−]?\d+(?:[.,]\d+)?)\s*°?\s*([NSEW])?/gi;

function axis(text: string, kind: 'lat' | 'lon'): { ok: true; value: number } | { ok: false; error: string } {
  const label = kind === 'lat' ? 'Latitude' : 'Longitude';
  const m = /^\s*([+\-−]?\d+(?:[.,]\d+)?)\s*°?\s*([NSEW])?\s*$/i.exec(text);
  if (!m) return { ok: false, error: `${label} must be a number of degrees, for example ${kind === 'lat' ? '-89.54' : '129.2'}.` };
  let v = Number(m[1].replace('−', '-').replace(',', '.'));
  const hemi = m[2]?.toUpperCase();
  if (hemi) {
    const allowed = kind === 'lat' ? 'NS' : 'EW';
    if (!allowed.includes(hemi)) return { ok: false, error: `${label} cannot end in ${hemi}.` };
    if (v < 0) return { ok: false, error: `${label}: use either a minus sign or ${hemi}, not both.` };
    if (hemi === 'S' || hemi === 'W') v = -v;
  }
  if (!Number.isFinite(v)) return { ok: false, error: `${label} must be a number.` };
  return { ok: true, value: v };
}

/** East longitude folded into -180 to 180. */
export function normaliseLon(lonDegEast: number): number {
  const v = ((((lonDegEast + 180) % 360) + 360) % 360) - 180;
  return Math.round(v * 1e9) / 1e9; // drop floating-point noise from the fold
}

export function parseCoords(latText: string, lonText: string): CoordParse {
  const lat = axis(latText, 'lat');
  if (!lat.ok) return lat;
  const lon = axis(lonText, 'lon');
  if (!lon.ok) return lon;
  if (Math.abs(lat.value) > 90) return { ok: false, error: 'Latitude must be between -90 and 90.' };
  if (lon.value < -180 || lon.value > 360) return { ok: false, error: 'East longitude must be between -180 and 360.' };
  return {
    ok: true,
    coords: { latDeg: lat.value, lonDegEast: normaliseLon(lon.value) },
    poleWarning: 90 - Math.abs(lat.value) <= POLE_WARNING_DEG,
  };
}

/** Splits pasted "lat, lon" text into the two fields; null when it does not hold exactly two numbers. */
export function splitPaste(text: string): { lat: string; lon: string } | null {
  const parts = [...text.matchAll(TOKEN)].map((m) => m[0].trim());
  return parts.length === 2 ? { lat: parts[0], lon: parts[1] } : null;
}

export const POLE_MESSAGE =
  `This point is within ${POLE_WARNING_DEG}° of a pole. Longitude has almost no meaning there, so the horizon and the Sun and Earth directions are unreliable.`;
