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
  /** `date_landed_utc` from sites.json (CONTRACTS section 3): a UTC date or date-time, or null when not sourced. */
  dateLandedUtc?: string | null;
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

/* ---- Metrics, events and scoring (T2.4, T2.6; Part 6 and Part 8) ---- */
/** `cautious` is always the pessimistic end of a range and `optimistic` the favourable end (Part 6). */
export interface MetricRange {
  cautious: number;
  optimistic: number;
}

/** Part 6, "Per body, over the chosen window". Durations in ms, fractions 0..1. */
export interface BodyMetrics {
  visibleFraction: MetricRange;
  longestVisibleMs: MetricRange;
  longestOutageMs: MetricRange;
  outageCount: MetricRange;
  /** Time with no usable data (terrain or ephemeris gap). Counted like marginal: in neither cautious end. */
  unknownMs: number;
}

/** Part 6 metric set. */
export interface Metrics {
  windowMs: number;
  sun: BodyMetrics;
  earth: BodyMetrics;
  bothFraction: MetricRange;
  neitherFraction: MetricRange;
  longestBothMs: MetricRange;
  longestNeitherMs: MetricRange;
}

/** A rise or set as a range: the time spent inside the margin band (Part 5). */
export interface EventRange {
  kind: 'rise' | 'set';
  earliestMs: number;
  latestMs: number;
}

export type Outcome = 'Confirmed' | 'Possible' | 'Fail';

/** Part 8 constraints. An absent key is not checked. */
export interface Constraints {
  minSunFraction?: number;
  maxDarknessMs?: number;
  maxEarthBlackoutMs?: number;
  minBothFraction?: number;
}

export type ConstraintKey = keyof Constraints;

export interface MissionProfile {
  id: string;
  name: string;
  durationMs: number;
  constraints: Constraints;
  /** Part 8: starting values are arbitrary and always labelled "example profile". */
  example: true;
}

export interface ConstraintCheck {
  key: ConstraintKey;
  limit: number;
  value: MetricRange;
  passCautious: boolean;
  passOptimistic: boolean;
}

/** One candidate start date in the delay explorer strip (Part 8). */
export interface DelayPoint {
  startMs: number;
  sunFractionCautious: number;
  longestDarknessMs: number;
}
