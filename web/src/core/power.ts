/**
 * Illustrative solar input model (docs/Part10_Power_Model.md, T2.7). Optional, not part of scoring.
 *
 * Panel power = irradiance x area x efficiency x cos(incidence) x visibility.
 * This is an educational aid, not a mission power forecast. Ignored (Part10): dust, degradation and
 * temperature; light scattered from terrain; self-shadowing and lander shadowing; the Sun's disk
 * being partly blocked at the horizon; electrical losses, loads and thermal limits.
 */

import type { Sky } from './types';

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
