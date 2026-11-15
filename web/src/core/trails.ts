/**
 * Travel lines (pure): where the Sun, Earth and Moon go over the clock window, as polylines in Moon radii in the
 * Moon-fixed frame (CONTRACTS section 8). Sun and Earth positions come straight from the ephemeris samples.
 * The Moon's orbit ring and Earth's orbit direction are schematic: they use the Moon's north pole as the orbit
 * normal and one mean orbital rate, so they are drawn dashed and labelled schematic on screen.
 */
import type { EphemerisSample } from './types';

export type V3 = [number, number, number];
export const MOON_RADIUS_KM = 1737.4;
/** Mean sidereal month (days): mean motion of the Moon around Earth. Standard value, used for the schematic ring only. */
export const SIDEREAL_MONTH_D = 27.321661;
/** Earth's mean orbital speed around the Sun (km/s). Standard value, used for the schematic tangent only. */
export const EARTH_ORBIT_KM_S = 29.78;
const DAY_MS = 86_400_000;

export interface Trail {
  /** Points in Moon radii, Moon at the origin. */
  points: V3[];
  /** Time of each point (ms since epoch), so the past and the future can be drawn differently. */
  timesMs: number[];
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const unit = (a: V3): V3 => {
  const l = len(a);
  return l > 0 ? scale(a, 1 / l) : [0, 0, 0];
};
const Z: V3 = [0, 0, 1];

export type Sampler = (tMs: number) => EphemerisSample | null;

/** Evenly spaced samples across the window; times with no data are skipped, nothing is invented. */
export function sampleWindow(startMs: number, endMs: number, stepMs: number, sample: Sampler): Array<{ tMs: number; s: EphemerisSample }> {
  const out: Array<{ tMs: number; s: EphemerisSample }> = [];
  for (let t = startMs; t <= endMs; t += stepMs) {
    const s = sample(t);
    if (s) out.push({ tMs: t, s });
  }
  return out;
}

/** Moon-scale view: the Sun's direction and Earth's direction on a ring of `radius` Moon radii around the Moon. */
export function directionTrails(series: Array<{ tMs: number; s: EphemerisSample }>, radius: number): { sun: Trail; earth: Trail } {
  return {
    sun: { points: series.map(({ s }) => scale(unit(s.sunUnit), radius)), timesMs: series.map((x) => x.tMs) },
    earth: { points: series.map(({ s }) => scale(unit(s.earthKm), radius)), timesMs: series.map((x) => x.tMs) },
  };
}

/** System scale: Earth's own track in the Moon-fixed frame (the libration loop), from the ephemeris. */
export function earthTrack(series: Array<{ tMs: number; s: EphemerisSample }>): Trail {
  return { points: series.map(({ s }) => scale(s.earthKm, 1 / MOON_RADIUS_KM)), timesMs: series.map((x) => x.tMs) };
}

/**
 * The Moon's orbit around Earth as a ring through the Moon, centred on Earth. The Moon moves in the direction of
 * the north pole crossed with the Earth-to-Moon direction. Schematic: the orbit normal is the Moon's north pole.
 */
export function moonOrbitRing(earthKm: V3, nowMs: number, fromMs: number, toMs: number, stepMs: number): Trail {
  const e = scale(earthKm, 1 / MOON_RADIUS_KM);
  const radius = len(e);
  const r = unit(scale(e, -1)); // from Earth toward the Moon
  const v = unit(cross(Z, r)); // direction of motion
  const omega = (2 * Math.PI) / (SIDEREAL_MONTH_D * DAY_MS);
  const points: V3[] = [], timesMs: number[] = [];
  for (let t = fromMs; t <= toMs; t += stepMs) {
    const th = omega * (t - nowMs);
    points.push(add(e, add(scale(r, radius * Math.cos(th)), scale(v, radius * Math.sin(th)))));
    timesMs.push(t);
  }
  return { points, timesMs };
}

/**
 * Earth's direction of travel around the Sun, as a straight line through Earth across `halfLength` Moon radii.
 * Over the distance drawn the real path is straight to a very good approximation. Schematic: Moon's north pole as normal.
 */
export function earthOrbitTangent(earthKm: V3, sunUnit: V3, nowMs: number, halfLength: number, points = 24): Trail {
  const e = scale(earthKm, 1 / MOON_RADIUS_KM);
  const dir = unit(cross(Z, scale(unit(sunUnit), -1)));
  const out: Trail = { points: [], timesMs: [] };
  for (let i = 0; i <= points; i++) {
    const s = -halfLength + (2 * halfLength * i) / points;
    out.points.push(add(e, scale(dir, s)));
    out.timesMs.push(nowMs + ((s * MOON_RADIUS_KM) / EARTH_ORBIT_KM_S) * 1000);
  }
  return out;
}

/** Index of the first point at or after `tMs`, or the last index. */
export function indexAt(t: Trail, tMs: number): number {
  const i = t.timesMs.findIndex((x) => x >= tMs);
  return i < 0 ? t.timesMs.length - 1 : i;
}

/** Position on the trail at a time, interpolated; null if the trail is empty. */
export function pointAt(t: Trail, tMs: number): V3 | null {
  const n = t.points.length;
  if (n === 0) return null;
  if (tMs <= t.timesMs[0]) return t.points[0];
  if (tMs >= t.timesMs[n - 1]) return t.points[n - 1];
  const i = indexAt(t, tMs);
  const a = t.points[i - 1], b = t.points[i];
  const k = (tMs - t.timesMs[i - 1]) / (t.timesMs[i] - t.timesMs[i - 1]);
  return add(a, scale(sub(b, a), k));
}
