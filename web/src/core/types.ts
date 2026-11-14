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
}

export interface Scenario {
  siteId: string;
  startMs: number;
  durationMs: number;
  landerClass: LanderClass;
}
