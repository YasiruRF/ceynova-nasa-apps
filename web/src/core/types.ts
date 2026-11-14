export type BodyName = 'sun' | 'earth';
export type VisState = 'clear' | 'marginal' | 'blocked';
export type Tier = 'terrain_20m' | 'terrain_80m' | 'geometric';
export type LanderClass = 'small' | 'medium' | 'large';

export interface Site {
  id: string;
  name: string;
  latDeg: number;
  lonDegEast: number;
  tier: Tier;
  category: string;
  coordKind: string;
  coordSource: string;
  coordNote: string;
  verified: boolean;
}

export interface HorizonProfile {
  siteId: string;
  landerClass: LanderClass;
  /** Coordinates used by the horizon calculation, also used by geometry. */
  latDeg: number;
  lonDegEast: number;
  /** Metres relative to the 1737.4 km reference sphere; may be negative. */
  groundElevationM: number;
  /** Nonnegative metres above local ground, not total reference-sphere altitude. */
  observerHeightM: number;
  azStepDeg: number;
  n: number;
  elevationDeg: Float32Array;
  valid: Uint8Array;
  partial: boolean;
  /** null resolution = geometric (flat) */
  resolutionM: number | null;
}

export interface EphemerisSample {
  sunUnit: [number, number, number];
  sunDistKm: number;
  earthKm: [number, number, number];
}

export interface Sky {
  azDeg: number;
  elDeg: number;
  angRadDeg: number;
  distKm: number;
}

export interface Interval {
  startMs: number;
  endMs: number;
  state: VisState;
  startsBeforeWindow: boolean;
  endsAfterWindow: boolean;
  /** Production output always supplies these; optional for existing mock consumers. */
  startBoundary?: 'window' | 'transition' | 'data_gap';
  endBoundary?: 'window' | 'transition' | 'data_gap';
}

/** Half-open UTC millisecond range; start sampleable, end exclusive. */
export interface CoverageRange { startMs: number; endMs: number; }
export interface DataGap extends CoverageRange { reason: 'terrain_gap' | 'ephemeris_gap'; }
export interface IntervalsResult { intervals: Interval[]; gaps: DataGap[]; }
export interface VisibilityContext {
  site: Pick<Site, 'id' | 'latDeg' | 'lonDegEast'>;
  sampleAt(tMs: number): EphemerisSample | null;
  coverageRanges: CoverageRange[];
  observerHeightM: number;
}

export interface Scenario {
  siteId: string;
  startMs: number;
  durationMs: number;
  landerClass: LanderClass;
}
