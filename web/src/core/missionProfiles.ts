import type { MissionProfile } from './scoringTypes';

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const example = (profile: MissionProfile): MissionProfile => Object.freeze({
  ...profile, constraints: Object.freeze({ ...profile.constraints }),
});

/** Arbitrary Part08 starting assumptions retained from the provisional presets, NOT mission requirements. */
export const EXAMPLE_PROFILES: readonly MissionProfile[] = Object.freeze([
  example({ id: 'short-sortie', name: 'Short sortie', durationMs: 3 * DAY_MS,
    example: true, label: 'example profile', provenance: 'assumption',
    constraints: { minSunFraction: 0.8, maxEarthBlackoutMs: 6 * HOUR_MS } }),
  example({ id: 'long-duration', name: 'Long duration', durationMs: 28 * DAY_MS,
    example: true, label: 'example profile', provenance: 'assumption',
    constraints: { minSunFraction: 0.5, maxDarknessMs: 120 * HOUR_MS } }),
  example({ id: 'comms-critical', name: 'Comms-critical', durationMs: 14 * DAY_MS,
    example: true, label: 'example profile', provenance: 'assumption',
    constraints: { maxEarthBlackoutMs: 12 * HOUR_MS, minBothFraction: 0.4 } }),
  example({ id: 'survive-the-night', name: 'Survive the night', durationMs: 14 * DAY_MS,
    example: true, label: 'example profile', provenance: 'assumption',
    constraints: { maxDarknessMs: 48 * HOUR_MS } }),
]);
