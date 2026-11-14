import { MARGIN_DEG } from '../../core/config';
import type { Interval, Scenario, Tier } from '../../core/types';
import { bothIntervals, mockIntervals, mockMetrics, type Metrics } from '../../mock';

export interface ScenarioResult {
  scenario: Scenario;
  tier: Tier;
  sun: Interval[];
  earth: Interval[];
  both: Interval[];
  metrics: Metrics;
}

/**
 * MOCK result for one scenario (T3.0). It joins the mock intervals and the mock metrics the same way the real
 * modules will (core/visibility.ts and core/metrics.ts), so swapping them in changes only these two calls.
 */
export function mockScenarioResult(scenario: Scenario, tier: Tier): ScenarioResult {
  const margin = MARGIN_DEG[tier];
  const sun = mockIntervals('sun', scenario, margin);
  const earth = mockIntervals('earth', scenario, margin);
  return { scenario, tier, sun, earth, both: bothIntervals(sun, earth), metrics: mockMetrics(sun, earth, scenario.durationMs) };
}
