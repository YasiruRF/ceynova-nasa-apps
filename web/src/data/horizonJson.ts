/**
 * Reads horizon JSON (CONTRACTS section 4, and section 5 for the backend's extra resolution_m)
 * into the HorizonProfile type of section 6. Anything that does not match is rejected, never patched.
 */

import type { HorizonProfile, LanderClass } from '../core/types';

const CLASSES: readonly LanderClass[] = ['small', 'medium', 'large'];

export class HorizonFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'HorizonFormatError';
  }
}

interface HorizonJson {
  format?: unknown;
  site_id?: unknown;
  lander_class?: unknown;
  observer_height_m?: unknown;
  az_step_deg?: unknown;
  az_zero?: unknown;
  az_direction?: unknown;
  n?: unknown;
  elevation_deg?: unknown;
  valid?: unknown;
  partial?: unknown;
  resolution_m?: unknown;
  dem?: { resolution_m?: unknown } | null;
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/**
 * `siteId` and `landerClass` override the file's own values when given (the backend answers for a
 * custom point, which has no site id of its own).
 */
export function parseHorizonJson(raw: unknown, override: { siteId?: string; landerClass?: LanderClass } = {}): HorizonProfile {
  const j = (raw ?? {}) as HorizonJson;
  if (j.format !== 1) throw new HorizonFormatError(`Unsupported horizon format ${String(j.format)}`);
  if (j.az_zero !== 'north' || j.az_direction !== 'clockwise') {
    throw new HorizonFormatError('Horizon azimuths must start at north and run clockwise');
  }
  if (!isNum(j.az_step_deg) || !isNum(j.n) || !Number.isInteger(j.n) || Math.abs(j.n * j.az_step_deg - 360) > 1e-9) {
    throw new HorizonFormatError('Horizon n x az_step_deg must cover 360 degrees');
  }
  const n = j.n;
  if (!Array.isArray(j.elevation_deg) || j.elevation_deg.length !== n || !j.elevation_deg.every(isNum)) {
    throw new HorizonFormatError(`elevation_deg must hold ${n} finite numbers`);
  }
  if (!Array.isArray(j.valid) || j.valid.length !== n || !j.valid.every((v) => v === 0 || v === 1)) {
    throw new HorizonFormatError(`valid must hold ${n} values of 0 or 1`);
  }
  if (!isNum(j.observer_height_m)) throw new HorizonFormatError('observer_height_m must be a number');
  const landerClass = override.landerClass ?? j.lander_class;
  if (!CLASSES.includes(landerClass as LanderClass)) throw new HorizonFormatError(`Unknown lander class ${String(landerClass)}`);
  const siteId = override.siteId ?? j.site_id;
  if (typeof siteId !== 'string' || !siteId) throw new HorizonFormatError('site_id missing');
  const resolution = isNum(j.resolution_m) ? j.resolution_m : isNum(j.dem?.resolution_m) ? j.dem!.resolution_m : null;
  if (resolution === null) throw new HorizonFormatError('Terrain horizon without a DEM resolution');
  const valid = Uint8Array.from(j.valid as number[]);
  return {
    siteId,
    landerClass: landerClass as LanderClass,
    observerHeightM: j.observer_height_m,
    azStepDeg: j.az_step_deg,
    n,
    elevationDeg: Float32Array.from(j.elevation_deg as number[]),
    valid,
    partial: j.partial === true || valid.includes(0),
    resolutionM: resolution as number,
  };
}

/**
 * The flat horizon used for geometric sites and for every fallback: elevation 0 everywhere, all valid,
 * resolutionM null (CONTRACTS section 6: null resolution = geometric).
 */
export function flatHorizon(siteId: string, landerClass: LanderClass, observerHeightM: number): HorizonProfile {
  const n = 720;
  return {
    siteId,
    landerClass,
    observerHeightM,
    azStepDeg: 0.5,
    n,
    elevationDeg: new Float32Array(n),
    valid: new Uint8Array(n).fill(1),
    partial: false,
    resolutionM: null,
  };
}
