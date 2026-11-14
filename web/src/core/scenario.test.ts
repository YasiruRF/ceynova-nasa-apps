import { describe, expect, it } from 'vitest';
import {
  coverageMessage, differenceChips, elapsedMs, fidelityWarning, shiftStart, toElapsed, withLander, withSite,
  type ScenarioMetrics,
} from './scenario';
import type { Interval, Scenario } from './types';

const H = 3_600_000;
const DAY = 24 * H;
const A: Scenario = { siteId: 'a', landerClass: 'medium', startMs: Date.UTC(2026, 10, 14), durationMs: 7 * DAY };

const metrics = (sunH: number, darkH: number, earthH: number, blackH: number, bothH: number, windowMs = 7 * DAY): ScenarioMetrics => ({
  windowMs,
  sun: { visibleFraction: { cautious: (sunH * H) / windowMs, optimistic: 1 }, longestOutageMs: { cautious: darkH * H, optimistic: 0 } },
  earth: { visibleFraction: { cautious: (earthH * H) / windowMs, optimistic: 1 }, longestOutageMs: { cautious: blackH * H, optimistic: 0 } },
  bothFraction: { cautious: (bothH * H) / windowMs, optimistic: 1 },
});

describe('scenario B is A with one thing changed', () => {
  it('shifts only the start and keeps the duration (a delay)', () => {
    const b = shiftStart(A, 7);
    expect(b.startMs - A.startMs).toBe(7 * DAY);
    expect({ ...b, startMs: 0 }).toEqual({ ...A, startMs: 0 });
  });
  it('changes only the site or only the lander class', () => {
    expect(withSite(A, 'z')).toEqual({ ...A, siteId: 'z' });
    expect(withLander(A, 'large')).toEqual({ ...A, landerClass: 'large' });
  });
  it('allows an earlier start', () => {
    expect(shiftStart(A, -2).startMs).toBe(A.startMs - 2 * DAY);
  });
});

describe('alignment by elapsed mission time', () => {
  const iv = (s: number, e: number): Interval => ({ startMs: s, endMs: e, state: 'clear', startsBeforeWindow: false, endsAfterWindow: false });
  it('moves both scenarios to start at T+0 whatever their absolute dates', () => {
    const b = shiftStart(A, 7);
    const ea = toElapsed([iv(A.startMs, A.startMs + DAY)], A);
    const eb = toElapsed([iv(b.startMs, b.startMs + DAY)], b);
    expect(ea).toEqual(eb);
    expect(ea[0].startMs).toBe(0);
  });
  it('reports elapsed time of a clock time', () => {
    expect(elapsedMs(A, A.startMs + 3 * H)).toBe(3 * H);
  });
});

describe('coverage', () => {
  it('accepts a window inside the ephemeris years and rejects one outside', () => {
    expect(coverageMessage(A)).toBeNull();
    expect(coverageMessage({ ...A, startMs: Date.UTC(2023, 5, 1) })).toMatch(/1969 to 1972, 2019, 2024 to 2040/);
    expect(coverageMessage({ ...A, startMs: Date.UTC(1969, 6, 20) })).toBeNull(); // Apollo 11 (T5.7)
    expect(coverageMessage({ ...A, startMs: Date.UTC(2040, 11, 30) })).not.toBeNull(); // ends in 2041
  });
});

describe('fidelity mismatch', () => {
  it('warns only when the tiers differ', () => {
    expect(fidelityWarning('terrain_20m', 'terrain_20m')).toBeNull();
    expect(fidelityWarning('terrain_20m', 'terrain_80m')).toMatch(/20 m.*80 m/);
    expect(fidelityWarning('terrain_20m', 'geometric')).toMatch(/flat horizon/);
  });
});

describe('difference chips', () => {
  const a = metrics(62, 18, 100, 6, 40);
  const b = metrics(41, 52, 100, 6, 20);
  const chips = differenceChips({ kind: 'start', shiftDays: 7 }, a, b);
  it('follows the Part 8 template with computed values and the cautious label', () => {
    expect(chips[0]).toBe(
      'Starting 7 days later: Sun above terrain horizon 2 d 14 h → 41 h (cautious); longest darkness 18 h → 2 d 4 h.',
    );
  });
  it('says no change instead of inventing a difference', () => {
    expect(chips[1]).toContain(', unchanged');
  });
  it('never uses comparative judgement or the forbidden words', () => {
    const text = chips.join(' ').toLowerCase();
    for (const w of ['better', 'best', 'worse', 'worst', 'sunlit', 'communication', 'power available', 'score']) {
      expect(text).not.toContain(w);
    }
  });
  it('reads shares as percentages when the windows differ in length', () => {
    const long = metrics(62, 18, 100, 6, 40, 14 * DAY);
    expect(differenceChips({ kind: 'duration' }, a, long)[0]).toMatch(/%/);
  });
  it('names the sites and the direction of a delay', () => {
    expect(differenceChips({ kind: 'site', fromName: 'Rim', toName: 'Peak' }, a, b)[0]).toMatch(/^Peak instead of Rim:/);
    expect(differenceChips({ kind: 'start', shiftDays: -1 }, a, b)[0]).toMatch(/^Starting 1 day earlier:/);
  });
});
