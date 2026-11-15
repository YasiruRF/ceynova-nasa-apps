export type BodyName = 'sun' | 'earth';
export type VisState = 'clear' | 'marginal' | 'blocked';
export type Tier = 'terrain_20m' | 'terrain_60m' | 'terrain_80m' | 'geometric';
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
export interface Interpretations<T> { cautious: T; optimistic: T; }
export type StateDurationsMs = Record<VisState, number>;
export type StatePairDurationsMs = Record<VisState, StateDurationsMs>;
export interface CoverageSummary {
  ranges: CoverageRange[];
  knownMs: number;
  missingMs: number;
  fraction: number;
}
export interface BodyMetricValues {
  visibleFraction: Interpretations<number>;
  longestVisibleMs: Interpretations<number>;
  longestOutageMs: Interpretations<number>;
  /** Named interpretations, NOT numerical lower/upper bounds. */
  outageCount: Interpretations<number>;
}
export interface CombinedMetricValues {
  bothVisibleFraction: Interpretations<number>;
  neitherVisibleFraction: Interpretations<number>;
  longestBothVisibleMs: Interpretations<number>;
  longestNeitherVisibleMs: Interpretations<number>;
}
export type FullWindowValues<T> =
  | { status: 'complete'; values: T }
  | { status: 'incomplete'; values: null };
export type BodyMetricsResult = FullWindowValues<BodyMetricValues> & {
  coverage: CoverageSummary;
  knownDurationsMs: StateDurationsMs;
};
export type CombinedMetricsResult = FullWindowValues<CombinedMetricValues> & {
  coverage: CoverageSummary;
  /** Sun rows, Earth columns, measured only on the intersection of known periods. */
  knownStatePairsMs: StatePairDurationsMs;
};
export interface MetricsResult {
  window: CoverageRange;
  windowMs: number;
  sun: BodyMetricsResult;
  earth: BodyMetricsResult;
  combined: CombinedMetricsResult;
}
export type VisibilityEventKind = 'rise' | 'set';
export interface EventRange {
  kind: VisibilityEventKind;
  earliestMs: number;
  latestMs: number;
}
export type EventAvailability =
  | { status: 'found'; event: EventRange }
  | { status: 'none'; event: null }
  | { status: 'incomplete'; event: null; reason: 'data_gap' | 'clipped_transition' | 'unresolved_transition' };
export interface NextEventsResult {
  fromMs: number;
  /** Absolute, exclusive observation endpoint, not a duration. */
  searchEndMs: number;
  coverage: CoverageSummary;
  rise: EventAvailability;
  set: EventAvailability;
}
export interface NextEventsDependencies {
  /** startMs is the stable observation/grid anchor, not the moving clock time. */
  scenario: Pick<Scenario, 'siteId' | 'landerClass' | 'startMs'>;
  horizon: HorizonProfile;
  marginDeg: number;
  visibility: VisibilityContext;
}

export type {
  ConstraintCheck, ConstraintKey, ConstraintProfile, Constraints, DelayExplorerOptions,
  DelayExplorerResult, DelayPoint, EvaluationResult, MissionProfile, Outcome,
} from './scoringTypes';
