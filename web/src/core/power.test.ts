import { describe, it, expect } from 'vitest';
// @ts-ignore node types are not part of the web stack; Vitest runs in Node
import * as fs from 'node:fs';
// @ts-ignore
import * as path from 'node:path';
import { clearEphemerisCache, loadEphemeris, parseEphemeris, sampleAt } from './ephemeris';
import { skyOf } from './geometry';
import {
  AU_KM, BATTERY_LINE_CAVEAT, batteryEnergyWh, POWER_BANNER, POWER_IGNORED, POWER_OUTPUT_LABEL, cosIncidence, energyWh, irradianceWm2, panelPowerW, SOLAR_CONSTANT_W_M2, type PanelSpec,
} from './power';
import type { Interval } from './types';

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

describe('power model: energy over a window (T2.7, Part10)', () => {
  const H = 3_600_000;
  const T0 = Date.UTC(2026, 0, 1);
  const iv = (startH: number, endH: number, state: Interval['state']): Interval => ({
    startMs: T0 + startH * H, endMs: T0 + endH * H, state, startsBeforeWindow: false, endsAfterWindow: false,
  });
  const pointed: PanelSpec = { areaM2: 1, efficiency: 0.2, orientation: { kind: 'two_axis' } };

  it('cautious counts clear only, optimistic adds marginal, blocked adds nothing', () => {
    const sky = () => atOneAu(5);
    const r = energyWh(pointed, [iv(0, 2, 'clear'), iv(2, 3, 'marginal'), iv(3, 8, 'blocked')], sky);
    const p = 1361 * 0.2;
    expect(r.cautiousWh).toBeCloseTo(p * 2, 6);
    expect(r.optimisticWh).toBeCloseTo(p * 3, 6);
    expect(r.cautiousWhPerM2).toBeCloseTo(r.cautiousWh, 9);
  });

  it('matches the exact integral for a Sun rising steadily from 0 to 10 degrees (horizontal panel)', () => {
    // el(t) = 10 deg x t / 10 h, so the integral of sin(el) over 10 h is 10 h x (1 - cos 10 deg) / (10 deg in radians).
    const rad = (10 * Math.PI) / 180;
    const sky = (t: number) => atOneAu((10 * (t - T0)) / (10 * H));
    const r = energyWh({ ...pointed, orientation: { kind: 'horizontal' } }, [iv(0, 10, 'clear')], sky);
    const exact = 1361 * 0.2 * 10 * (1 - Math.cos(rad)) / rad;
    expect(Math.abs(r.cautiousWh - exact) / exact).toBeLessThan(1e-9);
  });

  it('scales total energy with area but not the per-m2 figure', () => {
    const sky = () => atOneAu(20);
    const one = energyWh(pointed, [iv(0, 4, 'clear')], sky);
    const four = energyWh({ ...pointed, areaM2: 4 }, [iv(0, 4, 'clear')], sky);
    expect(four.cautiousWh).toBeCloseTo(4 * one.cautiousWh, 6);
    expect(four.cautiousWhPerM2).toBeCloseTo(one.cautiousWhPerM2, 9);
  });

  it('handles no intervals, zero-length intervals, intervals shorter than one step, and bad intervals', () => {
    const sky = () => atOneAu(5);
    expect(energyWh(pointed, [], sky).optimisticWh).toBe(0);
    expect(energyWh(pointed, [iv(1, 1, 'clear')], sky).cautiousWh).toBe(0);
    expect(energyWh(pointed, [iv(0, 1 / 60, 'clear')], sky).cautiousWh).toBeCloseTo(1361 * 0.2 / 60, 9);
    expect(() => energyWh(pointed, [iv(2, 1, 'clear')], sky)).toThrow(RangeError);
  });

  it('uses the Sun distance at each time (inverse square)', () => {
    const far = energyWh(pointed, [iv(0, 1, 'clear')], () => ({ elDeg: 5, azDeg: 0, distKm: 2 * AU_KM }));
    expect(far.cautiousWh).toBeCloseTo(1361 * 0.2 / 4, 9);
  });
});

describe('power model with real ephemeris and geometry (T2.7)', () => {
  it('a 10-minute step agrees with a 1-minute step over a week at the Shackleton rim point', () => {
    const load = (y: number) => {
      const b = fs.readFileSync(path.resolve(__dirname, `../../../data/ephemeris/${y}.bin`));
      loadEphemeris(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
    };
    clearEphemerisCache();
    load(2026);
    const sites = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../../data/sites.json'), 'utf8')) as
      { id: string; lat_deg: number; lon_deg_east: number }[];
    const s = sites.find((x) => x.id === 'shackleton_rim')!;
    const site = { latDeg: s.lat_deg, lonDegEast: s.lon_deg_east };
    const sky = (t: number) => skyOf('sun', sampleAt(t), site, 2);
    // Pretend the whole week is clear: this checks only the integration step, not visibility.
    const start = Date.UTC(2026, 2, 1);
    const week: Interval[] = [{ startMs: start, endMs: start + 7 * 86_400_000, state: 'clear', startsBeforeWindow: false, endsAfterWindow: false }];
    // In this week the Sun is roughly south of the site (azimuth about 155 to 191 degrees), so the fixed panel faces south.
    // A horizontal panel is left out: the Sun's centre stays just below the flat plane (about -0.3 degrees), so it gets 0.
    for (const orientation of [{ kind: 'vertical_tracking' }, { kind: 'vertical_fixed', facingAzDeg: 180 }] as const) {
      const panel: PanelSpec = { areaM2: 1, efficiency: 0.2, orientation };
      const coarse = energyWh(panel, week, sky).cautiousWh;
      const fine = energyWh(panel, week, sky, 60_000).cautiousWh;
      expect(fine).toBeGreaterThan(0);
      expect(Math.abs(coarse - fine) / fine).toBeLessThan(1e-4);
    }
  });
});

describe('power model: battery line and wording (T2.7, Part10)', () => {
  it('battery energy = load x longest darkness', () => {
    expect(batteryEnergyWh(100, 3 * 3_600_000)).toBeCloseTo(300, 9);
    expect(batteryEnergyWh(0, 1e9)).toBe(0);
    expect(() => batteryEnergyWh(-1, 1)).toThrow(RangeError);
    expect(() => batteryEnergyWh(1, Number.NaN)).toThrow(RangeError);
  });

  it('keeps the fixed wording and never uses banned phrases', () => {
    expect(POWER_BANNER).toBe('Illustrative solar input, not a mission power forecast');
    const all = [POWER_BANNER, POWER_OUTPUT_LABEL, BATTERY_LINE_CAVEAT, ...POWER_IGNORED].join(' ').toLowerCase();
    for (const banned of ['power available', 'mission energy', 'sunlit', 'communication', 'best site', 'landing safe']) {
      expect(all).not.toContain(banned);
    }
    expect(POWER_IGNORED).toHaveLength(5);
  });
});
