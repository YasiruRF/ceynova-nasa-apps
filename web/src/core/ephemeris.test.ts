// @ts-ignore
import * as fs from 'node:fs';
// @ts-ignore
import * as path from 'node:path';
import { describe, it, expect, beforeEach } from 'vitest';
import {
  parseEphemeris,
  sampleAt,
  sampleFromEphemeris,
  loadEphemeris,
  clearEphemerisCache,
  getEphemerisForYear,
  hasEphemerisForYear,
} from './ephemeris';

declare const __dirname: string;

function loadRealEphemerisBuffer(year: number): ArrayBuffer {
  const filePath = path.resolve(__dirname, `../../../data/ephemeris/${year}.bin`);
  const buf = fs.readFileSync(filePath);
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}

interface GoldenEpoch {
  utc: string;
  t_ms: number;
  sun_unit: [number, number, number];
  sun_dist_km: number;
  earth_km: [number, number, number];
}

interface GoldenFixture {
  epochs: GoldenEpoch[];
}

function loadRealGoldenFixture(): GoldenFixture {
  const filePath = path.resolve(__dirname, '../../../tests/fixtures/ephemeris_golden.json');
  return JSON.parse(fs.readFileSync(filePath, 'utf8')) as GoldenFixture;
}

describe('Ephemeris loader and Catmull-Rom sampler (T2.1)', () => {
  beforeEach(() => {
    clearEphemerisCache();
  });

  describe('parseEphemeris', () => {
    it('parses a valid little-endian binary ephemeris buffer from T1.3', () => {
      const buffer = loadRealEphemerisBuffer(2025);
      const parsed = parseEphemeris(buffer);

      expect(parsed.header.format).toBe(1);
      expect(parsed.header.year).toBe(2025);
      expect(parsed.header.frame).toBe('MOON_ME');
      expect(parsed.header.step_s).toBe(1800);
      expect(parsed.header.count).toBe(365 * 48 + 5);
      expect(parsed.samples.length).toBe(parsed.header.count * 7);
      expect(parsed.stepMs).toBe(1800 * 1000);
      expect(new Date(parsed.startMs).toISOString()).toBe('2024-12-31T23:00:00.000Z');
    });

    it('throws when buffer is less than 4 bytes', () => {
      const tinyBuf = new ArrayBuffer(2);
      expect(() => parseEphemeris(tinyBuf)).toThrow('Invalid ephemeris buffer');
    });

    it('throws when header length exceeds buffer length', () => {
      const buf = new ArrayBuffer(8);
      const view = new DataView(buf);
      view.setUint32(0, 1000, true);
      expect(() => parseEphemeris(buf)).toThrow('exceeds buffer size');
    });

    it('throws when JSON header is invalid', () => {
      const buf = new ArrayBuffer(16);
      const view = new DataView(buf);
      view.setUint32(0, 4, true);
      const u8 = new Uint8Array(buf);
      u8.set([123, 123, 123, 123], 4); // "{{{{"
      expect(() => parseEphemeris(buf)).toThrow('Failed to parse ephemeris JSON header');
    });

    it('throws when sample float data is truncated', () => {
      const fullBuffer = loadRealEphemerisBuffer(2025);
      const truncated = fullBuffer.slice(0, fullBuffer.byteLength - 28);
      expect(() => parseEphemeris(truncated)).toThrow('expected at least');
    });
  });

  describe('Cache management', () => {
    it('stores and retrieves ephemeris by year', () => {
      const buf = loadRealEphemerisBuffer(2025);
      expect(hasEphemerisForYear(2025)).toBe(false);

      const parsed = loadEphemeris(buf);
      expect(hasEphemerisForYear(2025)).toBe(true);
      expect(getEphemerisForYear(2025)).toBe(parsed);

      clearEphemerisCache();
      expect(hasEphemerisForYear(2025)).toBe(false);
    });
  });

  describe('Sampling and Catmull-Rom interpolation', () => {
    it('matches exact sample values at grid nodes (u = 0)', () => {
      const buf = loadRealEphemerisBuffer(2025);
      const data = parseEphemeris(buf);

      // Sample index 10 (within cubic interpolation bounds i0 >= 1)
      const nodeIndex = 10;
      const tMs = data.startMs + nodeIndex * data.stepMs;
      const sample = sampleFromEphemeris(data, tMs);

      const base = nodeIndex * 7;
      const expectedSunUx = data.samples[base + 0];
      const expectedSunUy = data.samples[base + 1];
      const expectedSunUz = data.samples[base + 2];
      const expectedSunDist = data.samples[base + 3];
      const expectedEarthX = data.samples[base + 4];
      const expectedEarthY = data.samples[base + 5];
      const expectedEarthZ = data.samples[base + 6];

      expect(sample.sunUnit[0]).toBeCloseTo(expectedSunUx, 5);
      expect(sample.sunUnit[1]).toBeCloseTo(expectedSunUy, 5);
      expect(sample.sunUnit[2]).toBeCloseTo(expectedSunUz, 2);
      expect(sample.sunDistKm).toBeCloseTo(expectedSunDist, 2);
      expect(sample.earthKm[0]).toBeCloseTo(expectedEarthX, 2);
      expect(sample.earthKm[1]).toBeCloseTo(expectedEarthY, 2);
      expect(sample.earthKm[2]).toBeCloseTo(expectedEarthZ, 2);
    });

    it('interpolates smoothly at midpoints between nodes (u = 0.5)', () => {
      const buf = loadRealEphemerisBuffer(2025);
      const data = parseEphemeris(buf);

      const nodeIndex = 20;
      const tMidMs = data.startMs + (nodeIndex + 0.5) * data.stepMs;
      const sample = sampleFromEphemeris(data, tMidMs);

      // Interpolated distance should be bounded between adjacent points for smooth curve
      const d1 = data.samples[nodeIndex * 7 + 3];
      const d2 = data.samples[(nodeIndex + 1) * 7 + 3];
      const minD = Math.min(d1, d2);
      const maxD = Math.max(d1, d2);

      expect(sample.sunDistKm).toBeGreaterThanOrEqual(minD - 500);
      expect(sample.sunDistKm).toBeLessThanOrEqual(maxD + 500);
    });

    it('re-normalises the Sun unit vector to exactly unit length', () => {
      const buf = loadRealEphemerisBuffer(2025);
      const data = parseEphemeris(buf);

      // Check at 50 arbitrary intermediate timestamps
      for (let i = 2; i < 52; i++) {
        const tMs = data.startMs + (i + 0.37) * data.stepMs;
        const sample = sampleFromEphemeris(data, tMs);
        const norm = Math.hypot(sample.sunUnit[0], sample.sunUnit[1], sample.sunUnit[2]);
        expect(norm).toBeCloseTo(1.0, 6);
      }
    });

    it('throws RangeError when timestamp is outside the cubic spline padding range', () => {
      const buf = loadRealEphemerisBuffer(2025);
      const data = parseEphemeris(buf);

      // Index 0 has no i0 - 1 sample
      expect(() => sampleFromEphemeris(data, data.startMs)).toThrow(RangeError);

      // Way beyond count
      expect(() => sampleFromEphemeris(data, data.startMs + 100000 * data.stepMs)).toThrow(RangeError);
    });
  });

  describe('Year boundary continuity', () => {
    it('samples across year boundaries seamlessly using 2-sample padding', () => {
      const buf2024 = loadRealEphemerisBuffer(2024);
      const buf2025 = loadRealEphemerisBuffer(2025);

      loadEphemeris(buf2024);
      loadEphemeris(buf2025);

      // Dec 31 2024 23:30:00 UTC (sampleable by both 2024 and 2025)
      const tDec31_2330 = Date.UTC(2024, 11, 31, 23, 30, 0);
      const sampleDec31 = sampleAt(tDec31_2330);
      expect(sampleDec31).toBeDefined();
      expect(Math.hypot(...sampleDec31.sunUnit)).toBeCloseTo(1.0, 6);

      // Jan 1 2025 00:00:00 UTC (exact year transition)
      const tJan1_0000 = Date.UTC(2025, 0, 1, 0, 0, 0);
      const sampleJan1 = sampleAt(tJan1_0000);
      expect(sampleJan1).toBeDefined();
      expect(Math.hypot(...sampleJan1.sunUnit)).toBeCloseTo(1.0, 6);

      // Jan 1 2025 00:30:00 UTC
      const tJan1_0030 = Date.UTC(2025, 0, 1, 0, 30, 0);
      const sampleJan1_30 = sampleAt(tJan1_0030);
      expect(sampleJan1_30).toBeDefined();
      expect(Math.hypot(...sampleJan1_30.sunUnit)).toBeCloseTo(1.0, 6);
    });

    it('throws an error if no ephemeris data is loaded for the requested year', () => {
      expect(() => sampleAt(Date.UTC(2030, 5, 1))).toThrow('No ephemeris data loaded for epoch');
    });
  });

  describe('Verification against T1.3 golden fixture', () => {
    it('matches SPICE golden fixture within 0.0001 degrees across all test epochs', () => {
      const fixture = loadRealGoldenFixture();

      // Pre-load all years present in the golden fixture
      const years = new Set(fixture.epochs.map((e) => new Date(e.t_ms).getUTCFullYear()));
      for (const year of years) {
        const buf = loadRealEphemerisBuffer(year);
        loadEphemeris(buf);
      }

      for (const epoch of fixture.epochs) {
        const actual = sampleAt(epoch.t_ms);

        // Compute angular error between expected SPICE unit vector and actual Sun unit vector
        const dotSun =
          epoch.sun_unit[0] * actual.sunUnit[0] +
          epoch.sun_unit[1] * actual.sunUnit[1] +
          epoch.sun_unit[2] * actual.sunUnit[2];
        const clampedDotSun = Math.max(-1, Math.min(1, dotSun));
        const angleDiffDeg = (Math.acos(clampedDotSun) * 180) / Math.PI;

        expect(angleDiffDeg).toBeLessThan(0.0001);

        // Sun distance error within Float32 resolution (relative error < 1e-6)
        expect(Math.abs(actual.sunDistKm - epoch.sun_dist_km)).toBeLessThan(100);

        // Earth position vector error within Float32 precision (< 100 metres)
        const earthDistDiffKm = Math.hypot(
          actual.earthKm[0] - epoch.earth_km[0],
          actual.earthKm[1] - epoch.earth_km[1],
          actual.earthKm[2] - epoch.earth_km[2]
        );
        expect(earthDistDiffKm).toBeLessThan(0.1);
      }
    });
  });
});
