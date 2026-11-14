/**
 * Illustrative solar input model (docs/Part10_Power_Model.md, T2.7). Optional, not part of scoring.
 *
 * Panel power = irradiance x area x efficiency x cos(incidence) x visibility.
 * This is an educational aid, not a mission power forecast. Ignored (Part10): dust, degradation and
 * temperature; light scattered from terrain; self-shadowing and lander shadowing; the Sun's disk
 * being partly blocked at the horizon; electrical losses, loads and thermal limits.
 */

import type { Interval, Sky } from './types';

/**
 * Total solar irradiance at 1 AU, W/m2. NASA data: 1361 W/m2 (SORCE), and 1361.6 +/- 0.3 W/m2 for
 * the 2019 solar minimum (TSIS-1). It varies with solar activity; the app states the value it uses.
 */
export const SOLAR_CONSTANT_W_M2 = 1361;
export const SOLAR_CONSTANT_SOURCE =
  'NASA GSFC solar irradiance science page (SORCE, 1361 W/m2): https://earth.gsfc.nasa.gov/climate/projects/solar-irradiance/science';

/** Astronomical unit in km, exact by definition (IAU 2012 Resolution B2: 149 597 870 700 m). */
export const AU_KM = 149_597_870.7;

/** Illustrative defaults (Part10): results read "per square metre"; 20 % efficiency is an assumption. */
export const DEFAULT_AREA_M2 = 1;
export const DEFAULT_EFFICIENCY = 0.2;

/** Irradiance at the Moon, scaled by the inverse square of the real Sun distance. W/m2. */
export function irradianceWm2(sunDistKm: number, baseWm2: number = SOLAR_CONSTANT_W_M2): number {
  if (!(sunDistKm > 0)) throw new RangeError(`Sun distance must be > 0 km, got ${sunDistKm}`);
  const r = AU_KM / sunDistKm;
  return baseWm2 * r * r;
}

export type Orientation =
  | { kind: 'horizontal' }
  /** Vertical panel facing a fixed azimuth (degrees clockwise from north), set by the user. */
  | { kind: 'vertical_fixed'; facingAzDeg: number }
  | { kind: 'vertical_tracking' }
  /** Ideal two-axis tracking: the upper bound. */
  | { kind: 'two_axis' };

const DEG = Math.PI / 180;

/**
 * cos(incidence) for the four Part10 presets, clamped at 0: a negative value means the Sun is
 * behind the panel, and a one-sided panel then receives nothing (assumption: one-sided panels).
 */
export function cosIncidence(orientation: Orientation, sunElDeg: number, sunAzDeg: number): number {
  let c: number;
  switch (orientation.kind) {
    case 'horizontal':
      c = Math.sin(sunElDeg * DEG);
      break;
    case 'vertical_fixed':
      c = Math.cos(sunElDeg * DEG) * Math.cos((sunAzDeg - orientation.facingAzDeg) * DEG);
      break;
    case 'vertical_tracking':
      c = Math.cos(sunElDeg * DEG);
      break;
    case 'two_axis':
      c = 1;
      break;
  }
  return Math.max(0, c);
}

export interface PanelSpec {
  areaM2: number;
  efficiency: number;
  orientation: Orientation;
  /** Irradiance at 1 AU; defaults to SOLAR_CONSTANT_W_M2. */
  baseWm2?: number;
}

function checkPanel(p: PanelSpec): void {
  if (!(p.areaM2 >= 0) || !Number.isFinite(p.areaM2)) throw new RangeError(`Panel area must be >= 0, got ${p.areaM2}`);
  if (!(p.efficiency >= 0 && p.efficiency <= 1)) throw new RangeError(`Efficiency must be 0..1, got ${p.efficiency}`);
}

/**
 * Panel output in W with the Sun visible, at a given Sun sky position and distance.
 * Visibility (clear, marginal, blocked) is applied by the energy functions, not here.
 */
export function panelPowerW(panel: PanelSpec, sun: Pick<Sky, 'elDeg' | 'azDeg' | 'distKm'>): number {
  checkPanel(panel);
  return irradianceWm2(sun.distKm, panel.baseWm2) * panel.areaM2 * panel.efficiency *
    cosIncidence(panel.orientation, sun.elDeg, sun.azDeg);
}

/** Energy as a range from the same Sun intervals (Part10 Visibility). */
export interface EnergyRange {
  /** Clear Sun intervals only. */
  cautiousWh: number;
  /** Clear plus marginal Sun intervals. */
  optimisticWh: number;
  /** The same per square metre of panel: "Illustrative solar energy input, Wh per m2 of panel". */
  cautiousWhPerM2: number;
  optimisticWhPerM2: number;
}

/** Largest time step for the energy integral. The Sun moves well under 1 degree in this time at the pole. */
export const ENERGY_STEP_MS = 10 * 60_000;

const MS_PER_HOUR = 3_600_000;

/** Simpson's rule over [a, b] with an even number of steps no longer than maxStepMs. Result in W x ms. */
function integrate(f: (tMs: number) => number, a: number, b: number, maxStepMs: number): number {
  const span = b - a;
  if (span <= 0) return 0;
  let n = Math.ceil(span / maxStepMs);
  if (n % 2 === 1) n++;
  const h = span / n;
  let sum = f(a) + f(b);
  for (let i = 1; i < n; i++) sum += (i % 2 === 1 ? 4 : 2) * f(a + i * h);
  return (sum * h) / 3;
}

/**
 * Illustrative solar energy over the Sun intervals of a window (from core/visibility.ts, T2.3).
 * `sunSkyAt` gives the Sun's elevation, azimuth and distance at a time (core/geometry.ts skyOf).
 * Blocked intervals add nothing.
 */
export function energyWh(
  panel: PanelSpec,
  sunIntervals: readonly Interval[],
  sunSkyAt: (tMs: number) => Pick<Sky, 'elDeg' | 'azDeg' | 'distKm'>,
  maxStepMs: number = ENERGY_STEP_MS,
): EnergyRange {
  checkPanel(panel);
  if (!(maxStepMs > 0)) throw new RangeError(`Step must be > 0 ms, got ${maxStepMs}`);
  const perM2 = { ...panel, areaM2: 1 };
  const powerPerM2 = (t: number) => panelPowerW(perM2, sunSkyAt(t));
  let clear = 0;
  let marginal = 0;
  for (const iv of sunIntervals) {
    if (!(iv.endMs >= iv.startMs)) throw new RangeError(`Interval ends before it starts: ${iv.startMs} .. ${iv.endMs}`);
    if (iv.state === 'blocked') continue;
    const e = integrate(powerPerM2, iv.startMs, iv.endMs, maxStepMs) / MS_PER_HOUR;
    if (iv.state === 'clear') clear += e;
    else marginal += e;
  }
  return {
    cautiousWhPerM2: clear,
    optimisticWhPerM2: clear + marginal,
    cautiousWh: clear * panel.areaM2,
    optimisticWh: (clear + marginal) * panel.areaM2,
  };
}

/**
 * Optional battery line (Part10): energy to cover the longest darkness = load x longest darkness.
 * The longest darkness comes from core/metrics.ts (T2.4, longest Sun outage). Call it once with the
 * cautious and once with the optimistic outage to get a range.
 * Ignores depth of discharge, heating loads and thermal limits; the UI must say so (BATTERY_LINE_CAVEAT).
 */
export function batteryEnergyWh(loadW: number, longestDarknessMs: number): number {
  if (!(loadW >= 0) || !Number.isFinite(loadW)) throw new RangeError(`Load must be >= 0 W, got ${loadW}`);
  if (!(longestDarknessMs >= 0) || !Number.isFinite(longestDarknessMs)) {
    throw new RangeError(`Longest darkness must be >= 0 ms, got ${longestDarknessMs}`);
  }
  return (loadW * longestDarknessMs) / MS_PER_HOUR;
}

/** Fixed wording for the panel (Part10 "Flags resolved" and "What is ignored"). Never "power available" or "mission energy". */
export const POWER_BANNER = 'Illustrative solar input, not a mission power forecast';
export const POWER_OUTPUT_LABEL = 'Illustrative solar energy input, Wh per m² of panel';
export const POWER_IGNORED = [
  'Dust, degradation and temperature effects on efficiency',
  'Light scattered from nearby terrain',
  'Panel self-shadowing and lander shadowing',
  "The Sun's disk being partly blocked at the horizon",
  'Spacecraft electrical losses, loads and thermal limits',
] as const;
export const BATTERY_LINE_CAVEAT = 'Ignores depth of discharge, heating loads and thermal limits';
