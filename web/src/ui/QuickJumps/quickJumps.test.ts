import { describe, expect, it } from 'vitest';
import { EPHEMERIS_COVERAGE_YEARS } from '../../core/config';
import type { Site } from '../../core/types';
import { APOLLO_LANDING_DATES, quickJumps } from './QuickJumps';

const site = (id: string, dateLandedUtc: string | null = null): Site => ({
  id, name: id, latDeg: 0, lonDegEast: 0, tier: 'geometric', category: 'c', coordKind: 'k', coordSource: `source-of-${id}`, coordNote: '', verified: true, dateLandedUtc,
});

describe('quick-jumps (T5.5)', () => {
  const jumps = quickJumps([site('shackleton_rim'), site('change4', '2019-01-03'), site('apollo17'), site('apollo11'), site('im1_odysseus', '2024-02-22T23:24:00Z')]);
  it('offers a jump only for a site with a sourced landing date, in date order', () => {
    expect(jumps.map((j) => j.siteId)).toEqual(['apollo11', 'apollo17', 'change4', 'im1_odysseus']);
  });
  it('starts at 00:00 UTC on the landing date and never uses a time of day', () => {
    expect(jumps[0].startMs).toBe(Date.UTC(1969, 6, 20));
    expect(jumps[3].startMs).toBe(Date.UTC(2024, 1, 22));
  });
  it('names the source of every date', () => {
    expect(jumps[0].source).toContain('nssdc.gsfc.nasa.gov');
    expect(jumps[2].source).toBe('source-of-change4');
  });
  it('every Apollo date falls in a year that has an ephemeris file', () => {
    for (const d of Object.values(APOLLO_LANDING_DATES)) {
      const y = Number(d.slice(0, 4));
      expect(EPHEMERIS_COVERAGE_YEARS.some((r) => y >= r.first && y <= r.last), d).toBe(true);
    }
  });
});
