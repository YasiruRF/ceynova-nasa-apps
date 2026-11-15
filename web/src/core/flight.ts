import { sampleAt } from './ephemeris';
import type { EphemerisSample } from './types';

/**
 * Flight and time path (pure). The leg from launch to touchdown is a schematic transfer: its phases are
 * typical fractions of the transit time and the transit time itself is the user's assumption. Nothing here is
 * a trajectory design. Touchdown (T+0) is the planner's loaded window.
 */
export const DAY_MS = 86_400_000;
export const MU_EARTH_KM3_S2 = 398_600.4418;
export const MU_MOON_KM3_S2 = 4_902.8001;
export const R_LEO_KM = 6_378.137 + 185;
export const R_LLO_KM = 1_737.4 + 100;
export const MEAN_EARTH_MOON_KM = 384_400;

export interface FlightPhase {
  id: 'launch' | 'tli' | 'midcourse' | 'loi' | 'descent' | 'touchdown';
  label: string;
  /** Fraction of the transit time after launch. Typical shape, an assumption. */
  at: number;
  note: string;
}

export const FLIGHT_PHASES: readonly FlightPhase[] = [
  { id: 'launch', label: 'Launch', at: 0, note: 'Leaves Earth for a parking orbit.' },
  { id: 'tli', label: 'Trans-lunar injection', at: 0.04, note: 'Burn that sets the course for the Moon.' },
  { id: 'midcourse', label: 'Mid-course correction', at: 0.5, note: 'A small burn to trim the course.' },
  { id: 'loi', label: 'Lunar orbit insertion', at: 0.88, note: 'Slows down to be captured by the Moon.' },
  { id: 'descent', label: 'Descent', at: 0.97, note: 'Leaves orbit for the surface.' },
  { id: 'touchdown', label: 'Touchdown (T+0)', at: 1, note: 'The start of your surface window.' },
];

export interface FlightPlan {
  launchMs: number;
  touchdownMs: number;
  surfaceEndMs: number;
  phases: Array<FlightPhase & { atMs: number; relDays: number }>;
}

export function flightPlan(touchdownMs: number, transitDays: number, surfaceDays: number): FlightPlan {
  const launchMs = touchdownMs - transitDays * DAY_MS;
  return {
    launchMs, touchdownMs, surfaceEndMs: touchdownMs + surfaceDays * DAY_MS,
    phases: FLIGHT_PHASES.map((p) => {
      const atMs = launchMs + p.at * transitDays * DAY_MS;
      return { ...p, atMs, relDays: (atMs - touchdownMs) / DAY_MS };
    }),
  };
}

/** Distance along the path for a fraction of the transit time: fast leaving Earth, slow arriving at the Moon. */
export const pathFraction = (timeFraction: number): number => 1 - Math.pow(1 - Math.max(0, Math.min(1, timeFraction)), 1.8);

export type P2 = [number, number];
/** Cubic Bezier point and direction at u in 0..1. */
export function bezier(p: [P2, P2, P2, P2], u: number): { x: number; y: number; angleDeg: number } {
  const v = 1 - u;
  const x = v * v * v * p[0][0] + 3 * v * v * u * p[1][0] + 3 * v * u * u * p[2][0] + u * u * u * p[3][0];
  const y = v * v * v * p[0][1] + 3 * v * v * u * p[1][1] + 3 * v * u * u * p[2][1] + u * u * u * p[3][1];
  const dx = 3 * v * v * (p[1][0] - p[0][0]) + 6 * v * u * (p[2][0] - p[1][0]) + 3 * u * u * (p[3][0] - p[2][0]);
  const dy = 3 * v * v * (p[1][1] - p[0][1]) + 6 * v * u * (p[2][1] - p[1][1]) + 3 * u * u * (p[3][1] - p[2][1]);
  return { x, y, angleDeg: (Math.atan2(dy, dx) * 180) / Math.PI };
}

/** Where the mission is at a time: on the way (fraction of the transit) or on the surface (days since touchdown). */
export function missionAt(plan: FlightPlan, tMs: number): { stage: 'transit' | 'surface'; transitFraction: number; surfaceDays: number } {
  if (tMs < plan.touchdownMs) {
    return { stage: 'transit', transitFraction: Math.max(0, (tMs - plan.launchMs) / (plan.touchdownMs - plan.launchMs)), surfaceDays: 0 };
  }
  return { stage: 'surface', transitFraction: 1, surfaceDays: (tMs - plan.touchdownMs) / DAY_MS };
}

/** Earth–Moon centre-to-centre distance from the loaded ephemeris, or the mean lunar distance if unloaded. */
export function earthMoonDistanceKm(
  tMs: number,
  sampler: (ms: number) => EphemerisSample | null = sampleAt,
): { km: number; source: 'ephemeris' | 'mean' } {
  const s = sampler(tMs);
  if (!s) return { km: MEAN_EARTH_MOON_KM, source: 'mean' };
  const [x, y, z] = s.earthKm;
  return { km: Math.hypot(x, y, z), source: 'ephemeris' };
}

export interface TransferMetrics {
  earthMoonKm: number;
  hohmannDays: number;
  tliDvKmS: number;
  loiDvKmS: number;
  totalDvKmS: number;
  /** Instantaneous vis-viva speed (km/s) at `pathFrac` along the Hohmann ellipse from 185 km LEO. */
  speedAt: (pathFrac: number) => { distKm: number; speedKmS: number };
}

/**
 * Patched-conic Hohmann transfer estimates from a 185 km LEO parking orbit to a 100 km lunar orbit at `earthMoonKm`.
 */
export function transferMetrics(earthMoonKm: number): TransferMetrics {
  const r1 = Math.max(R_LEO_KM + 1_000, earthMoonKm);
  const aH = (R_LEO_KM + r1) / 2;
  const hohmannDays = (Math.PI * Math.sqrt((aH * aH * aH) / MU_EARTH_KM3_S2)) / 86_400;
  const vLeo = Math.sqrt(MU_EARTH_KM3_S2 / R_LEO_KM);
  const vPerigee = Math.sqrt(MU_EARTH_KM3_S2 * (2 / R_LEO_KM - 1 / aH));
  const tliDvKmS = vPerigee - vLeo;

  const vMoon = Math.sqrt(MU_EARTH_KM3_S2 / r1);
  const vApogee = Math.sqrt(MU_EARTH_KM3_S2 * (2 / r1 - 1 / aH));
  const vInf = Math.abs(vMoon - vApogee);
  const vLlo = Math.sqrt(MU_MOON_KM3_S2 / R_LLO_KM);
  const vPerilune = Math.sqrt(vInf * vInf + (2 * MU_MOON_KM3_S2) / R_LLO_KM);
  const loiDvKmS = vPerilune - vLlo;

  return {
    earthMoonKm: r1,
    hohmannDays,
    tliDvKmS,
    loiDvKmS,
    totalDvKmS: tliDvKmS + loiDvKmS,
    speedAt: (pathFrac: number) => {
      const f = Math.max(0, Math.min(1, pathFrac));
      const distKm = R_LEO_KM + f * (r1 - R_LEO_KM);
      const speedKmS = Math.sqrt(Math.max(0, MU_EARTH_KM3_S2 * (2 / distKm - 1 / aH)));
      return { distKm, speedKmS };
    },
  };
}
