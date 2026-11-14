import { describe, it, expect } from 'vitest';
// @ts-ignore node types are not part of the web stack; Vitest runs in Node
import * as fs from 'node:fs';
// @ts-ignore
import * as path from 'node:path';
import { parseEphemeris } from './ephemeris';
import { AU_KM, cosIncidence, irradianceWm2, panelPowerW, SOLAR_CONSTANT_W_M2, type PanelSpec } from './power';

declare const __dirname: string;

const atOneAu = (elDeg: number, azDeg = 180) => ({ elDeg, azDeg, distKm: AU_KM });

describe('power model: irradiance and orientation (T2.7, Part10)', () => {
  it('reproduces the Part10 check: 2 degrees, 1 m2, 20 %, 1360 W/m2', () => {
    const base = { areaM2: 1, efficiency: 0.2, baseWm2: 1360 };
    const horizontal = panelPowerW({ ...base, orientation: { kind: 'horizontal' } }, atOneAu(2));
    const pointed = panelPowerW({ ...base, orientation: { kind: 'two_axis' } }, atOneAu(2));
    expect(horizontal).toBeCloseTo(9.49, 2); // "about 9.5 W"
    expect(pointed).toBeCloseTo(272, 6); // "about 272 W"
  });

  it('uses 1361 W/m2 at 1 AU by default', () => {
    expect(SOLAR_CONSTANT_W_M2).toBe(1361);
    expect(irradianceWm2(AU_KM)).toBeCloseTo(1361, 9);
  });

  it('scales irradiance by the inverse square of the Sun distance', () => {
    expect(irradianceWm2(2 * AU_KM)).toBeCloseTo(1361 / 4, 9);
    expect(() => irradianceWm2(0)).toThrow(RangeError);
  });

  it('varies by about +/- 3.5 % (about 7 % peak to peak) over a real year of Sun distances (Part10)', () => {
    const b = fs.readFileSync(path.resolve(__dirname, '../../../data/ephemeris/2026.bin'));
    const eph = parseEphemeris(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
    let min = Infinity, max = 0;
    for (let i = 0; i < eph.header.count; i++) {
      const d = eph.samples[i * 7 + 3];
      min = Math.min(min, d);
      max = Math.max(max, d);
    }
    const hi = irradianceWm2(min), lo = irradianceWm2(max);
    expect(hi / lo).toBeGreaterThan(1.06);
    expect(hi / lo).toBeLessThan(1.08);
    expect(lo).toBeLessThan(1361);
    expect(hi).toBeGreaterThan(1361);
  });

  it('gives the four Part10 orientation presets', () => {
    expect(cosIncidence({ kind: 'horizontal' }, 30, 0)).toBeCloseTo(0.5, 12);
    expect(cosIncidence({ kind: 'vertical_tracking' }, 60, 123)).toBeCloseTo(0.5, 12);
    expect(cosIncidence({ kind: 'two_axis' }, 5, 77)).toBe(1);
    // vertical fixed: cos(el) x cos(az difference)
    expect(cosIncidence({ kind: 'vertical_fixed', facingAzDeg: 90 }, 0, 150)).toBeCloseTo(0.5, 12);
    expect(cosIncidence({ kind: 'vertical_fixed', facingAzDeg: 350 }, 0, 10)).toBeCloseTo(Math.cos(20 * Math.PI / 180), 12);
  });

  it('gives nothing when the Sun is behind a one-sided panel', () => {
    expect(cosIncidence({ kind: 'vertical_fixed', facingAzDeg: 0 }, 1, 180)).toBe(0);
    expect(cosIncidence({ kind: 'horizontal' }, -0.5, 0)).toBe(0); // visible over a low terrain horizon, but below the panel plane
  });

  it('scales with area and efficiency, and rejects bad inputs', () => {
    const p: PanelSpec = { areaM2: 3, efficiency: 0.25, orientation: { kind: 'two_axis' } };
    expect(panelPowerW(p, atOneAu(10))).toBeCloseTo(1361 * 3 * 0.25, 9);
    expect(() => panelPowerW({ ...p, efficiency: 1.5 }, atOneAu(10))).toThrow(RangeError);
    expect(() => panelPowerW({ ...p, areaM2: -1 }, atOneAu(10))).toThrow(RangeError);
  });
});
