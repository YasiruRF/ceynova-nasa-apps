/**
 * Ephemeris file loader, parser, and Catmull-Rom cubic sampler.
 * Conforms to docs/CONTRACTS.md §2 and §6.
 */

import type { CoverageRange, EphemerisSample } from './types';

export interface EphemerisHeader {
  format: number;
  year: number;
  frame: string;
  step_s: number;
  start_utc: string;
  count: number;
  fields: string[];
  aberration: string;
  kernels: string[];
  generated_utc: string;
}

export interface ParsedEphemeris {
  header: EphemerisHeader;
  samples: Float32Array;
  startMs: number;
  stepMs: number;
  minSampleableMs: number;
  maxSampleableMs: number;
}

/** In-memory cache of parsed ephemeris data keyed by calendar year */
const yearCache = new Map<number, ParsedEphemeris>();

/**
 * Parses a little-endian binary ephemeris ArrayBuffer.
 *
 * Buffer layout (CONTRACTS §2):
 * - bytes 0..3: uint32 headerLen (length N of UTF-8 JSON header, space-padded so 4+N is a multiple of 4)
 * - bytes 4..4+N: UTF-8 JSON header string
 * - then: Float32 array of shape [count][7]
 *   fields: [sun_ux, sun_uy, sun_uz, sun_dist_km, earth_x_km, earth_y_km, earth_z_km]
 */
export function parseEphemeris(buf: ArrayBuffer): ParsedEphemeris {
  if (buf.byteLength < 4) {
    throw new Error(`Invalid ephemeris buffer: size ${buf.byteLength} bytes is smaller than 4-byte header length.`);
  }

  const view = new DataView(buf);
  const headerLen = view.getUint32(0, true);

  const dataOffset = 4 + headerLen;
  if (dataOffset > buf.byteLength) {
    throw new Error(`Invalid ephemeris buffer: header length ${headerLen} exceeds buffer size ${buf.byteLength}.`);
  }

  const u8View = new Uint8Array(buf, 4, headerLen);
  const decoder = new TextDecoder('utf-8');
  const jsonStr = decoder.decode(u8View).trim();

  let header: EphemerisHeader;
  try {
    header = JSON.parse(jsonStr) as EphemerisHeader;
  } catch (err) {
    throw new Error(`Failed to parse ephemeris JSON header: ${(err as Error).message}`);
  }

  if (dataOffset % 4 !== 0) {
    throw new Error(`Invalid ephemeris buffer: data offset ${dataOffset} is not 4-byte aligned.`);
  }

  const expectedFloats = header.count * 7;
  const expectedBytes = dataOffset + expectedFloats * 4;
  if (buf.byteLength < expectedBytes) {
    throw new Error(
      `Invalid ephemeris buffer: expected at least ${expectedBytes} bytes for ${header.count} samples, got ${buf.byteLength}.`
    );
  }

  const samples = new Float32Array(buf, dataOffset, expectedFloats);
  const startMs = Date.parse(header.start_utc);
  if (Number.isNaN(startMs)) {
    throw new Error(`Invalid start_utc in ephemeris header: ${header.start_utc}`);
  }

  const stepMs = header.step_s * 1000;
  // Catmull-Rom requires i0 - 1 >= 0 (i0 >= 1) and i0 + 2 < count
  // min valid i0 = 1, so t >= startMs + 1 * stepMs
  // max valid i0 = count - 3, so t < startMs + (count - 2) * stepMs
  const minSampleableMs = startMs + stepMs;
  const maxSampleableMs = startMs + (header.count - 2) * stepMs;

  return {
    header,
    samples,
    startMs,
    stepMs,
    minSampleableMs,
    maxSampleableMs,
  };
}

/**
 * Registers parsed ephemeris data in the module cache for a specific year.
 */
export function setEphemerisForYear(year: number, data: ParsedEphemeris): void {
  yearCache.set(year, data);
}

/**
 * Parses and registers ephemeris data in the module cache.
 */
export function loadEphemeris(buf: ArrayBuffer): ParsedEphemeris {
  const parsed = parseEphemeris(buf);
  setEphemerisForYear(parsed.header.year, parsed);
  return parsed;
}

/**
 * Gets cached ephemeris data for a given year, if loaded.
 */
export function getEphemerisForYear(year: number): ParsedEphemeris | undefined {
  return yearCache.get(year);
}

/**
 * Checks whether ephemeris data for a given year is cached.
 */
export function hasEphemerisForYear(year: number): boolean {
  return yearCache.has(year);
}

/**
 * Clears the in-memory ephemeris cache.
 */
export function clearEphemerisCache(): void {
  yearCache.clear();
}

/** Actual cached interpolation domains, with exclusive upper endpoints (CONTRACTS §2). */
export function cachedEphemerisCoverage(): CoverageRange[] {
  return [...yearCache.values()].map((data) => ({ startMs: data.minSampleableMs, endMs: data.maxSampleableMs }));
}

/**
 * Uniform Catmull-Rom cubic spline interpolation through 4 points at parameter u in [0, 1].
 */
function catmullRom(p0: number, p1: number, p2: number, p3: number, u: number): number {
  const u2 = u * u;
  const u3 = u2 * u;
  return 0.5 * (
    2 * p1 +
    (-p0 + p2) * u +
    (2 * p0 - 5 * p1 + 4 * p2 - p3) * u2 +
    (-p0 + 3 * p1 - 3 * p2 + p3) * u3
  );
}

/**
 * Evaluates ephemeris data at a specific millisecond timestamp using uniform Catmull-Rom spline.
 * CONTRACTS §2:
 * "sample i is at start_utc + i·1800 s. For time t, use i0 = floor((t − start)/1800 s),
 * u = fraction, and Catmull-Rom (uniform) through samples i0−1, i0, i0+1, i0+2 for each channel.
 * Re-normalise the Sun unit vector after interpolation."
 */
export function sampleFromEphemeris(data: ParsedEphemeris, tMs: number): EphemerisSample {
  const dt = tMs - data.startMs;
  const stepMs = data.stepMs;
  const i0 = Math.floor(dt / stepMs);
  const u = (dt - i0 * stepMs) / stepMs;

  const count = data.header.count;
  if (i0 < 1 || i0 + 2 >= count) {
    throw new RangeError(
      `Timestamp ${new Date(tMs).toISOString()} (i0=${i0}, count=${count}) is outside the Catmull-Rom interpolation range [${new Date(data.minSampleableMs).toISOString()} - ${new Date(data.maxSampleableMs).toISOString()}].`
    );
  }

  const p0 = (i0 - 1) * 7;
  const p1 = i0 * 7;
  const p2 = (i0 + 1) * 7;
  const p3 = (i0 + 2) * 7;

  const samples = data.samples;

  // 7 channels:
  // 0: sun_ux, 1: sun_uy, 2: sun_uz
  // 3: sun_dist_km
  // 4: earth_x_km, 5: earth_y_km, 6: earth_z_km
  let sunUx = catmullRom(samples[p0], samples[p1], samples[p2], samples[p3], u);
  let sunUy = catmullRom(samples[p0 + 1], samples[p1 + 1], samples[p2 + 1], samples[p3 + 1], u);
  let sunUz = catmullRom(samples[p0 + 2], samples[p1 + 2], samples[p2 + 2], samples[p3 + 2], u);

  const sunDistKm = catmullRom(samples[p0 + 3], samples[p1 + 3], samples[p2 + 3], samples[p3 + 3], u);

  const earthX = catmullRom(samples[p0 + 4], samples[p1 + 4], samples[p2 + 4], samples[p3 + 4], u);
  const earthY = catmullRom(samples[p0 + 5], samples[p1 + 5], samples[p2 + 5], samples[p3 + 5], u);
  const earthZ = catmullRom(samples[p0 + 6], samples[p1 + 6], samples[p2 + 6], samples[p3 + 6], u);

  // Re-normalise Sun unit vector
  const sunNorm = Math.hypot(sunUx, sunUy, sunUz);
  if (sunNorm > 1e-12) {
    sunUx /= sunNorm;
    sunUy /= sunNorm;
    sunUz /= sunNorm;
  }

  return {
    sunUnit: [sunUx, sunUy, sunUz],
    sunDistKm,
    earthKm: [earthX, earthY, earthZ],
  };
}

/**
 * Samples the ephemeris at a given epoch in UTC milliseconds using cached year data.
 * Automatically checks the primary year and adjacent years across boundaries (using padding).
 */
export function sampleAt(tMs: number): EphemerisSample {
  const targetYear = new Date(tMs).getUTCFullYear();

  // Try the exact target year first
  const primaryData = yearCache.get(targetYear);
  if (primaryData && tMs >= primaryData.minSampleableMs && tMs < primaryData.maxSampleableMs) {
    return sampleFromEphemeris(primaryData, tMs);
  }

  // If near the start of the year, try the previous year (which has post-padding)
  const prevData = yearCache.get(targetYear - 1);
  if (prevData && tMs >= prevData.minSampleableMs && tMs < prevData.maxSampleableMs) {
    return sampleFromEphemeris(prevData, tMs);
  }

  // If near the end of the year, try the next year (which has pre-padding)
  const nextData = yearCache.get(targetYear + 1);
  if (nextData && tMs >= nextData.minSampleableMs && tMs < nextData.maxSampleableMs) {
    return sampleFromEphemeris(nextData, tMs);
  }

  // If primary data is loaded but slightly out of cubic bounds, provide a detailed message
  if (primaryData) {
    throw new RangeError(
      `Timestamp ${new Date(tMs).toISOString()} is outside sampleable range [${new Date(primaryData.minSampleableMs).toISOString()} - ${new Date(primaryData.maxSampleableMs).toISOString()}] of cached year ${targetYear}. Neighbouring year data is not cached.`
    );
  }

  throw new Error(
    `No ephemeris data loaded for epoch ${new Date(tMs).toISOString()} (year ${targetYear}). Load the corresponding ephemeris file first.`
  );
}
