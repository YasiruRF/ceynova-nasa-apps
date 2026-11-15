import { describe, expect, it } from 'vitest';
import { DEFAULT_ANSWERS, better, candidateSites, candidateStarts, constraintsOf, rank, regionOf, type Pick_ } from './missionAdvisor';
import type { Site } from './types';

const T0 = Date.UTC(2026, 11, 1);
const site = (id: string, lat: number, lon: number, tier: Site['tier'] = 'terrain_20m'): Site =>
  ({ id, name: id, latDeg: lat, lonDegEast: lon, tier } as Site);
const mk = (s: Site, outcome: Pick_['outcome'], score: number, startMs = T0): Pick_ =>
  ({ site: s, startMs, sun: 0, earth: 0, both: 0, longestDarkMs: 0, longestSilenceMs: 0, score, outcome, checks: [] });

describe('missionAdvisor', () => {
  it('maps answers to the limits the user stated', () => {
    expect(constraintsOf({ ...DEFAULT_ANSWERS(T0), power: 'solar', silence: 'any' })).toEqual({ maxDarknessMs: 0 });
    expect(constraintsOf({ ...DEFAULT_ANSWERS(T0), power: 'night', silence: '1d' })).toEqual({ maxEarthBlackoutMs: 24 * 3_600_000 });
  });
  it('tries five start dates only when the date is flexible', () => {
    expect(candidateStarts({ ...DEFAULT_ANSWERS(T0), flexDays: 0 })).toEqual([T0]);
    const s = candidateStarts({ ...DEFAULT_ANSWERS(T0), flexDays: 14 });
    expect(s).toHaveLength(5);
    expect(s[4] - s[0]).toBe(14 * 86_400_000);
  });
  it('classifies regions and filters sites', () => {
    const a = site('a', -89.9, 129), b = site('b', 0.7, 23.5, 'geometric'), c = site('c', -45, 177, 'geometric');
    expect([regionOf(a), regionOf(b), regionOf(c)]).toEqual(['south-pole', 'near-side', 'far-side']);
    expect(candidateSites({ ...DEFAULT_ANSWERS(T0), region: 'south-pole' }, [a, b, c])).toEqual([a]);
    expect(candidateSites({ ...DEFAULT_ANSWERS(T0), includeFlat: false }, [a, b, c])).toEqual([a]);
  });
  it('ranks by outcome first, then score, and keeps the best date per site', () => {
    const a = site('a', -89, 0), b = site('b', -88, 0);
    expect(better(mk(a, 'Possible', 0.9), mk(b, 'Confirmed', 0.1))).toBe(false);
    const ranked = rank([mk(a, 'Fail', 0.9), mk(a, 'Confirmed', 0.4, T0 + 1), mk(b, 'Possible', 0.8)]);
    expect(ranked.map((p) => [p.site.id, p.outcome, p.startMs])).toEqual([['a', 'Confirmed', T0 + 1], ['b', 'Possible', T0]]);
  });
});
