import { MARGIN_DEG } from '../../core/config';
import type { Tier } from '../../core/types';
import type { Source } from '../components';

/**
 * Text and figures for the Method and sources panel (T3.10). Every entry is copied from a project
 * document or report named in its `from` field; nothing here is measured by the UI. Anything that is
 * a guess is tagged 'assumption', and anything still unproven says so.
 */

export interface Kernel {
  file: string;
  purpose: string;
}

/** docs/Prerequisites.md section 2. */
export const KERNELS: Kernel[] = [
  { file: 'de440s.bsp', purpose: 'planetary and lunar positions (1849 to 2150)' },
  { file: 'moon_pa_de440_200625.bpc', purpose: 'lunar orientation (binary PCK)' },
  { file: 'moon_de440_250416.tf', purpose: 'lunar frame definitions (MOON_PA, MOON_ME)' },
  { file: 'moon_assoc_me.tf', purpose: 'makes MOON_ME the Moon body-fixed frame' },
  { file: 'naif0012.tls', purpose: 'leap seconds' },
  { file: 'pck00011.tpc', purpose: 'body radii (Sun, Earth)' },
];

export interface Dem {
  product: string;
  resolutionM: number;
  note: string;
}

/** docs/Prerequisites.md section 3 and data/README.md. */
export const DEMS: Dem[] = [
  { product: 'LDEM_80S_20MPP_ADJ', resolutionM: 20, note: 'LOLA south polar DEM; the terrain-aware 20 m tier' },
  { product: 'LDEM_80S_80MPP_ADJ', resolutionM: 80, note: 'LOLA south polar DEM; the terrain-aware 80 m tier and the backend default' },
  { product: 'SLDEM2015', resolutionM: 59, note: 'LOLA + Kaguya DEM, 60 S to 60 N; per-site patches for the terrain-aware 60 m tier (59 m within 30 km, 118 m beyond)' },
  { product: 'LDEM_60S_60MPP_ADJ', resolutionM: 60, note: 'LOLA DEM, 60 S to 90 S; 60 m patches for polar sites whose horizon reaches past 80 S' },
];

export const TIER_NAME: Record<Tier, string> = {
  terrain_20m: 'Terrain-aware, 20 m DEM',
  terrain_60m: 'Terrain-aware, 60 m DEM',
  terrain_80m: 'Terrain-aware, 80 m DEM',
  geometric: 'Geometric, flat horizon',
};

export const TIER_MEANING: Record<Tier, string> = {
  terrain_20m: 'The horizon is ray-marched over the 20 m LOLA DEM, so ridges and craters are part of the result.',
  terrain_60m: 'The horizon is ray-marched over a 60 m DEM patch (SLDEM2015 away from the poles, LOLA 60 S near them). Narrow ridges can be smoothed, so ranges are a little wider than at 20 m.',
  terrain_80m: 'The horizon is ray-marched over the 80 m LOLA DEM. It can smooth narrow ridges, so ranges are wider.',
  geometric: 'The horizon is flat at zero elevation. Terrain is not part of this result.',
};

export interface MarginRow {
  tier: Tier;
  name: string;
  marginDeg: number;
}

/** Margins come from core/config.ts, the single place they live. */
export const marginRows = (): MarginRow[] =>
  (Object.keys(MARGIN_DEG) as Tier[]).map((tier) => ({ tier, name: TIER_NAME[tier], marginDeg: MARGIN_DEG[tier] }));

export interface Note {
  text: string;
  source: Source;
  /** Where the statement comes from. */
  from: string;
}

export const ASSUMPTIONS: Note[] = [
  {
    text: 'The margin around the horizon (0.25, 0.4, 0.5 and 0.05 degrees) is a starting guess from DEM resolution. It has not been tuned against validation data.',
    source: 'assumption',
    from: 'docs/Part06_Metrics.md',
  },
  {
    text: 'The observer stands 2 m above local ground. This has not been checked against a real lander height.',
    source: 'assumption',
    from: 'docs/Part03_Fidelity_and_Horizon.md',
  },
  {
    text: 'A geometric result assumes zero ground elevation above the 1737.4 km reference sphere and a flat horizon.',
    source: 'assumption',
    from: 'docs/Part03_Fidelity_and_Horizon.md',
  },
  {
    text: 'Mission profiles and challenges are example profiles with arbitrary starting values. They are not mission requirements.',
    source: 'assumption',
    from: 'docs/Part08_Comparison_and_Scoring.md',
  },
  {
    text: 'Lander classes (small, medium, large) are presets. Their heights have not been taken from real lander specifications.',
    source: 'assumption',
    from: 'docs/Part03_Fidelity_and_Horizon.md',
  },
];

export const LIMITS: Note[] = [
  {
    text: 'Line of sight to Earth is a geometric statement. It does not say whether a radio link would work.',
    source: 'derived',
    from: 'docs/Part07_Visualisations.md',
  },
  {
    text: 'Sun above terrain horizon is a geometric statement. It does not say how much light reaches a surface or how much electrical output a panel would give.',
    source: 'derived',
    from: 'docs/Part06_Metrics.md',
  },
  {
    text: 'The 80 m DEM differed from the 20 m DEM by up to 1.37 degrees at one Shackleton rim point. The cause was not investigated.',
    source: 'derived',
    from: 'pipeline/reports/horizon_check.md',
  },
  {
    text: 'A horizon is complete only for a site whose map position is within about 154 km of the pole. Rays that leave the DEM are marked unknown, never clear.',
    source: 'derived',
    from: 'docs/Part03_Fidelity_and_Horizon.md',
  },
  {
    text: 'The origin and quality of the DEM data beyond 80 degrees south are unverified.',
    source: 'derived',
    from: 'pipeline/reports/horizon_check.md',
  },
  {
    text: 'Before 1972 the UTC conversion is approximate by a few seconds, because leap seconds are not defined then.',
    source: 'derived',
    from: 'pipeline/reports/kernel_check.md',
  },
  {
    text: 'The comparison with JPL Horizons covers one point and two times. It is evidence for the gate, not a validation of every site.',
    source: 'derived',
    from: 'pipeline/reports/first_result.md',
  },
];

export interface ValidationRow {
  utc: string;
  body: 'Sun' | 'Earth';
  quantity: 'azimuth' | 'elevation';
  spice: number;
  horizons: number;
  diff: number;
}

/**
 * SPICE against JPL Horizons at the Shackleton rim point (latitude -89.77978, east longitude
 * -156.36202), degrees. Copied from pipeline/reports/first_result.md section 3 (T1.2, gate G1).
 */
export const VALIDATION_ROWS: ValidationRow[] = [
  { utc: '2026-11-14 12:00', body: 'Sun', quantity: 'azimuth', spice: 276.879718, horizons: 276.879718, diff: 0 },
  { utc: '2026-11-14 12:00', body: 'Sun', quantity: 'elevation', spice: 1.582999, horizons: 1.582999, diff: 0 },
  { utc: '2026-11-14 12:00', body: 'Earth', quantity: 'azimuth', spice: 154.432421, horizons: 154.432422, diff: -0.000001 },
  { utc: '2026-11-14 12:00', body: 'Earth', quantity: 'elevation', spice: -4.320274, horizons: -4.320253, diff: -0.000021 },
  { utc: '2026-11-21 12:00', body: 'Sun', quantity: 'azimuth', spice: 191.740091, horizons: 191.740091, diff: 0 },
  { utc: '2026-11-21 12:00', body: 'Sun', quantity: 'elevation', spice: 1.323069, horizons: 1.323069, diff: 0 },
  { utc: '2026-11-21 12:00', body: 'Earth', quantity: 'azimuth', spice: 149.587144, horizons: 149.587145, diff: -0.000001 },
  { utc: '2026-11-21 12:00', body: 'Earth', quantity: 'elevation', spice: 4.696105, horizons: 4.696123, diff: -0.000018 },
];

export const VALIDATION_SUMMARY =
  'Largest azimuth or elevation difference between SPICE and JPL Horizons at this point: 0.000021 degrees (starting threshold 0.05 degrees).';

export const VALIDATION_FROM = 'pipeline/reports/first_result.md (T1.2, gate G1)';

/** Wording the project forbids (root CLAUDE.md section 4). Used by the test. */
export const FORBIDDEN_WORDS = ['sunlit', 'power available', 'communication', 'best site', 'landing safe'];
