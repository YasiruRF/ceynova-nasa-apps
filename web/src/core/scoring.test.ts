import { describe, expect, it } from 'vitest';
import { clipIntervals, metrics } from './metrics';
import { constraintChecks, delayExplorer, evaluate, EXAMPLE_PROFILES } from './scoring';
import type { Interval, VisState } from './types';

const H = 3_600_000;
/** Contiguous intervals from [state, hours] pairs, starting at t = 0. `null` leaves a data gap. */
function seq(...parts: Array<[VisState | null, number]>): Interval[] {
  const out: Interval[] = [];
  let t = 0;
  for (const [state, hours] of parts) {
    if (state) out.push({ startMs: t, endMs: t + hours * H, state, startsBeforeWindow: false, endsAfterWindow: false });
    t += hours * H;
  }
  return out;
}
const win = (hours: number) => ({ startMs: 0, endMs: hours * H });

describe('scoring (Part 8)', () => {
  // Sun fraction 0.5 cautious, 0.7 optimistic.
  const m = metrics(seq(['clear', 5], ['marginal', 2], ['blocked', 3]), seq(['clear', 10]), win(10));

  it('is Confirmed when the cautious bound passes', () => {
    expect(evaluate({ constraints: { minSunFraction: 0.5 } }, m)).toBe('Confirmed');
  });
  it('is Possible when only the optimistic bound passes', () => {
    expect(evaluate({ constraints: { minSunFraction: 0.6 } }, m)).toBe('Possible');
  });
  it('is Fail when neither bound passes', () => {
    expect(evaluate({ constraints: { minSunFraction: 0.8 } }, m)).toBe('Fail');
    expect(evaluate({ constraints: { maxDarknessMs: 2 * H } }, m)).toBe('Fail');
  });
  it('checks only the constraints that are set', () => {
    expect(constraintChecks({}, m)).toEqual([]);
    expect(constraintChecks({ maxEarthBlackoutMs: H, minBothFraction: 0.1 }, m).map((c) => c.key)).toEqual(['maxEarthBlackoutMs', 'minBothFraction']);
  });
  it('ships the four Part 8 profiles, each labelled example', () => {
    expect(EXAMPLE_PROFILES.map((p) => p.id)).toEqual(['short-sortie', 'long-duration', 'comms-critical', 'survive-the-night']);
    expect(EXAMPLE_PROFILES.every((p) => p.example === true)).toBe(true);
  });
  it('delay explorer matches a direct calculation for each start date', () => {
    const year = seq(['clear', 30], ['marginal', 2], ['blocked', 20], ['marginal', 2], ['clear', 46]);
    const pts = delayExplorer(year, [0, 50 * H], 24 * H, 10 * H);
    expect(pts).toHaveLength(6);
    for (const p of pts) {
      const w = { startMs: p.startMs, endMs: p.startMs + 24 * H };
      const direct = metrics(clipIntervals(year, w.startMs, w.endMs), [], w);
      expect(p.sunFractionCautious).toBe(direct.sun.visibleFraction.cautious);
      expect(p.longestDarknessMs).toBe(direct.sun.longestOutageMs.cautious);
    }
  });
});
