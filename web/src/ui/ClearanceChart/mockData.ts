import { MARGIN_DEG } from '../../core/config';
import type { Site } from '../../core/types';
import { mockClearanceSeries } from '../../mock';
import type { ClearanceData } from './clearance';

const STEP_MS = 30 * 60_000;

/** MOCK clearance series for the chart (T3.0) until core/visibility.ts (T2.3) can supply the real one. */
export function mockClearanceData(site: Site, startMs: number, endMs: number): ClearanceData {
  const scenario = { siteId: site.id, landerClass: 'medium' as const, startMs, durationMs: endMs - startMs };
  return {
    startMs,
    endMs,
    marginDeg: MARGIN_DEG[site.tier],
    sun: mockClearanceSeries('sun', scenario, STEP_MS),
    earth: mockClearanceSeries('earth', scenario, STEP_MS),
  };
}
