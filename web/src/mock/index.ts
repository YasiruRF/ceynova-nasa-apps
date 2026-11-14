/**
 * Mock science layer (T3.0). A temporary stand-in for core/visibility,
 * core/metrics, core/events and core/scoring (T2.3, T2.4, T2.6) so the UI can
 * be built first. Nothing here is NASA data or derived from it.
 *
 * Rules:
 *  - Every panel that shows a number from this folder shows <MockBadge />.
 *  - Nothing in src/core may import from here.
 *  - When the real modules land, swap the imports and delete this folder.
 */
export const MOCK_LABEL = 'Mock data';
export const MOCK_NOTE = 'Placeholder numbers for layout only. Not computed from NASA data.';

export * from './types';
export { mockClearanceDeg } from './curve';
export { mockIntervals, mockClearanceSeries, clipIntervals, bothIntervals, stateOf, type ClearanceSeries } from './visibility';
export { mockMetrics } from './metrics';
export { mockNextEvents, mockEventFinder, mockAllEvents } from './events';
export { EXAMPLE_PROFILES, mockConstraintChecks, mockEvaluate, mockDelayExplorer } from './scoring';
