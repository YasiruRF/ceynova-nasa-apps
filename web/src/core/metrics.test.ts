import { describe, expect, it } from 'vitest';
import { allEvents, eventFinder, nextEvents } from './events';
import { bothIntervals, clipIntervals, metrics } from './metrics';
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

describe('metrics (Part 6)', () => {
  // clear 4, marginal 1, blocked 3, marginal 1, clear 1 = 10 h
  const sun = seq(['clear', 4], ['marginal', 1], ['blocked', 3], ['marginal', 1], ['clear', 1]);
  const earth = seq(['clear', 10]);

  it('reports the visible fraction as clear only to clear plus marginal', () => {
    const m = metrics(sun, earth, win(10));
    expect(m.sun.visibleFraction).toEqual({ cautious: 0.5, optimistic: 0.7 });
    expect(m.earth.visibleFraction).toEqual({ cautious: 1, optimistic: 1 });
  });

  it('reports longest visibility, longest outage and outage count at both ends', () => {
    const m = metrics(sun, earth, win(10));
    expect(m.sun.longestVisibleMs).toEqual({ cautious: 4 * H, optimistic: 5 * H });
    expect(m.sun.longestOutageMs).toEqual({ cautious: 5 * H, optimistic: 3 * H });
    expect(m.sun.outageCount).toEqual({ cautious: 1, optimistic: 1 });
  });

  it('computes both and neither from the overlap of the two bodies', () => {
    const e2 = seq(['blocked', 6], ['clear', 4]);
    const m = metrics(sun, e2, win(10));
    expect(m.bothFraction).toEqual({ cautious: 0.1, optimistic: 0.2 }); // 9-10 clear; 8-10 not blocked
    expect(m.neitherFraction).toEqual({ cautious: 0.2, optimistic: 0.1 }); // 4-6 sun not clear and earth blocked; 5-6 both blocked
    expect(m.longestBothMs.cautious).toBe(H);
  });

  it('handles always above and always below', () => {
    const up = metrics(seq(['clear', 10]), seq(['clear', 10]), win(10));
    expect(up.sun.outageCount).toEqual({ cautious: 0, optimistic: 0 });
    expect(up.bothFraction.cautious).toBe(1);
    const down = metrics(seq(['blocked', 10]), seq(['blocked', 10]), win(10));
    expect(down.sun.longestOutageMs).toEqual({ cautious: 10 * H, optimistic: 10 * H });
    expect(down.neitherFraction.optimistic).toBe(1);
  });

  it('treats a data gap as unknown: in neither cautious end, and reported', () => {
    const gappy = seq(['clear', 4], [null, 2], ['clear', 4]);
    const m = metrics(gappy, earth, win(10));
    expect(m.sun.unknownMs).toBe(2 * H);
    expect(m.sun.visibleFraction).toEqual({ cautious: 0.8, optimistic: 1 });
    expect(m.sun.longestVisibleMs).toEqual({ cautious: 4 * H, optimistic: 10 * H });
    expect(m.sun.longestOutageMs).toEqual({ cautious: 2 * H, optimistic: 0 });
  });

  it('clips an interval cut by the window edge and keeps ranges self-consistent', () => {
    const m = metrics(sun, earth, { startMs: 2 * H, endMs: 7 * H });
    expect(m.sun.visibleFraction.cautious).toBeCloseTo(2 / 5);
    expect(m.sun.visibleFraction.optimistic).toBeGreaterThanOrEqual(m.sun.visibleFraction.cautious);
    expect(m.sun.longestOutageMs.cautious).toBeGreaterThanOrEqual(m.sun.longestOutageMs.optimistic);
    const cut = clipIntervals(sun, 2 * H, 7 * H);
    expect(cut[0].startsBeforeWindow).toBe(true);
    expect(cut[cut.length - 1].endsAfterWindow).toBe(true);
  });

  it('rejects overlapping intervals and an empty window', () => {
    expect(() => metrics([...sun, ...sun], earth, win(10))).toThrow(RangeError);
    expect(() => metrics(sun, earth, win(0))).toThrow(RangeError);
  });

  it('both row is clear only where both are clear and agrees with the metric', () => {
    const e2 = seq(['blocked', 6], ['clear', 4]);
    const both = bothIntervals(sun, e2);
    expect(both.map((b) => b.state)).toEqual(['blocked', 'marginal', 'clear']);
    const clearMs = both.filter((b) => b.state === 'clear').reduce((a, b) => a + b.endMs - b.startMs, 0);
    expect(clearMs / (10 * H)).toBe(metrics(sun, e2, win(10)).bothFraction.cautious);
  });
});

describe('events (Part 5)', () => {
  const sun = seq(['clear', 4], ['marginal', 1], ['blocked', 3], ['marginal', 1], ['clear', 1]);

  it('gives the next set and rise as ranges', () => {
    const { rise, set } = nextEvents(sun, 0, 10 * H);
    expect(set).toEqual({ kind: 'set', earliestMs: 4 * H, latestMs: 5 * H });
    expect(rise).toEqual({ kind: 'rise', earliestMs: 8 * H, latestMs: 9 * H });
    expect(allEvents(sun).map((e) => e.kind)).toEqual(['set', 'rise']);
  });

  it('returns null when no transition is inside the search limit', () => {
    expect(nextEvents(sun, 0, 2 * H)).toEqual({ rise: null, set: null });
    expect(nextEvents(seq(['clear', 10]), 0, 10 * H)).toEqual({ rise: null, set: null });
  });

  it('never invents an event from a window edge, a data gap or a marginal excursion', () => {
    expect(allEvents(seq(['marginal', 1], ['clear', 3]))).toEqual([]);
    expect(allEvents(seq(['blocked', 2], [null, 1], ['marginal', 1], ['clear', 3]))).toEqual([]);
    expect(allEvents(seq(['clear', 2], ['marginal', 1], ['clear', 3]))).toEqual([]);
  });

  it('event finder always steps forward and returns null when nothing is left', () => {
    const find = eventFinder({ sun, earth: seq(['clear', 10]) });
    expect(find('sun', 'set', 0, 10 * H)).toBe(4 * H);
    expect(find('sun', 'set', 4 * H, 10 * H)).toBeNull();
    expect(find('sun', 'rise', 4 * H, 10 * H)).toBe(8 * H);
    expect(find('earth', 'rise', 0, 10 * H)).toBeNull();
  });
});
