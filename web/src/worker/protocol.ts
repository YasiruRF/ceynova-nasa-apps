/**
 * Messages between the main thread and the intervals worker (T2.5).
 * Every request carries an id; the worker answers each one exactly once with the same id.
 */

import type { BodyName, HorizonProfile, IntervalsResult, Scenario, VisibilityContext } from '../core/types';
import type { YearLoadErrorCode } from '../data/ephemerisYears';

export interface LoadYearsRequest {
  type: 'loadYears';
  id: number;
  startMs: number;
  endMs: number;
}

export interface IntervalsRequest {
  type: 'intervals';
  id: number;
  scenario: Scenario;
  horizon: HorizonProfile;
  marginDeg: number;
  bodies: BodyName[];
  site: VisibilityContext['site'];
  observerHeightM: number;
}

export type WorkerRequest = LoadYearsRequest | IntervalsRequest;

export type WorkerErrorCode =
  | YearLoadErrorCode
  | 'bad_request'
  | 'internal';

export type WorkerResponse =
  | { type: 'loadYears'; id: number; ok: true; years: number[] }
  | { type: 'intervals'; id: number; ok: true; results: Partial<Record<BodyName, IntervalsResult>> }
  | { type: WorkerRequest['type']; id: number; ok: false; code: WorkerErrorCode; message: string; year?: number };
