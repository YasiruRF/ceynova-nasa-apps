import { describe, expect, it } from 'vitest';
import type { Interval, Scenario } from '../core/types';
import {
  EXAMPLE_PROFILES,
  MOCK_LABEL,
  clipIntervals,
  mockClearanceDeg,
  mockConstraintChecks,
  mockDelayExplorer,
  bothIntervals,
  mockAllEvents,
  mockEvaluate,
  mockEventFinder,
  mockIntervals,
  mockMetrics,
  mockNextEvents,
  stateOf,
} from './index';

const DAY = 86_400_000;
const HOUR = 3_600_000;
const START = Date.UTC(2026, 10, 14);
const scenario = (siteId: string, days = 28): Scenario => ({
  siteId,
  startMs: START,
  durationMs: days * DAY,
  landerClass: 'medium',
});
const MARGIN = 0.25;
const SITES = ['shackleton-rim', 'malapert', 'site-a', 'site-b', 'apollo-11'];

const iv = (startH: number, endH: number, state: Interval['state']): Interval => ({
  startMs: startH * HOUR,
  endMs: endH * HOUR,
  state,
  startsBeforeWindow: false,
  endsAfterWindow: false,
});

describe('mock intervals', () => {
  it('are deterministic', () => {
    expect(mockIntervals('sun', scenario('site-a'), MARGIN)).toEqual(mockIntervals('sun', scenario('site-a'), MARGIN));
  });

  it('differ between sites', () => {
    expect(mockIntervals('sun', scenario('site-a'), MARGIN)).not.toEqual(
      mockIntervals('sun', scenario('site-b'), MARGIN),
    );
  });

  it('cover the window with no gaps and no repeated state', () => {
    for (const site of SITES) {
      for (const body of ['sun', 'earth'] as const) {
        const s = scenario(site);
        const list = mockIntervals(body, s, MARGIN);
        expect(list[0].startMs).toBe(s.startMs);
        expect(list[list.length - 1].endMs).toBe(s.startMs + s.durationMs);
        for (let i = 1; i < list.length; i++) {
          expect(list[i].startMs).toBe(list[i - 1].endMs);
          expect(list[i].state).not.toBe(list[i - 1].state);
        }
      }
    }
  });

  it('put each boundary within one second of the state change', () => {
    const s = scenario('site-a');
    const list = mockIntervals('sun', s, MARGIN);
    expect(list.length).toBeGreaterThan(2);
    for (let i = 0; i < list.length - 1; i++) {
      const t = list[i].endMs;
      expect(stateOf(mockClearanceDeg('sun', s.siteId, t - 1500), MARGIN)).toBe(list[i].state);
      expect(stateOf(mockClearanceDeg('sun', s.siteId, t + 500), MARGIN)).toBe(list[i + 1].state);
    }
  });

  it('never step from clear to blocked without a marginal interval', () => {
    const list = mockIntervals('sun', scenario('site-a', 90), MARGIN);
    for (let i = 1; i < list.length; i++) {
      const pair = [list[i - 1].state, list[i].state].sort().join('>');
      expect(pair).not.toBe('blocked>clear');
    }
  });

  it('flag an interval cut by the window edge', () => {
    const list = mockIntervals('sun', scenario('site-a'), MARGIN);
    expect(list[0].startsBeforeWindow).toBe(true);
    expect(list[list.length - 1].endsAfterWindow).toBe(true);
  });

  it('return nothing for an empty window', () => {
    expect(mockIntervals('sun', { ...scenario('site-a'), durationMs: 0 }, MARGIN)).toEqual([]);
  });

  it('clip to a sub-window and flag the cut ends', () => {
    const cut = clipIntervals([iv(0, 10, 'clear'), iv(10, 20, 'blocked')], 5 * HOUR, 15 * HOUR);
    expect(cut.map((c) => [c.startMs / HOUR, c.endMs / HOUR])).toEqual([[5, 10], [10, 15]]);
    expect(cut[0].startsBeforeWindow).toBe(true);
    expect(cut[1].endsAfterWindow).toBe(true);
  });
});

describe('mock metrics', () => {
  const sun = [iv(0, 10, 'clear'), iv(10, 12, 'marginal'), iv(12, 20, 'blocked'), iv(20, 22, 'marginal'), iv(22, 40, 'clear')];
  const earth = [iv(0, 16, 'blocked'), iv(16, 18, 'marginal'), iv(18, 40, 'clear')];
  const m = mockMetrics(sun, earth, 40 * HOUR);

  it('reports the visible fraction as clear only to clear plus marginal', () => {
    expect(m.sun.visibleFraction.cautious).toBeCloseTo(28 / 40);
    expect(m.sun.visibleFraction.optimistic).toBeCloseTo(32 / 40);
  });

  it('reports longest visibility and longest outage at both ends', () => {
    expect(m.sun.longestVisibleMs).toEqual({ cautious: 18 * HOUR, optimistic: 20 * HOUR });
    expect(m.sun.longestOutageMs).toEqual({ cautious: 12 * HOUR, optimistic: 8 * HOUR });
    expect(m.sun.outageCount).toEqual({ cautious: 1, optimistic: 1 });
  });

  it('computes both and neither from the overlap of the two bodies', () => {
    expect(m.bothFraction.cautious).toBeCloseTo(18 / 40); // 22..40
    expect(m.bothFraction.optimistic).toBeCloseTo(20 / 40); // 20..40
    expect(m.neitherFraction.cautious).toBeCloseTo(8 / 40); // 10..18
    expect(m.neitherFraction.optimistic).toBeCloseTo(4 / 40); // 12..16
    expect(m.longestBothMs.cautious).toBe(18 * HOUR);
    expect(m.longestNeitherMs.cautious).toBe(8 * HOUR);
  });

  it('keeps every range self-consistent on generated intervals', () => {
    for (const site of SITES) {
      const s = scenario(site);
      const r = mockMetrics(mockIntervals('sun', s, MARGIN), mockIntervals('earth', s, MARGIN), s.durationMs);
      for (const b of [r.sun, r.earth]) {
        expect(b.visibleFraction.cautious).toBeLessThanOrEqual(b.visibleFraction.optimistic);
        expect(b.visibleFraction.optimistic).toBeLessThanOrEqual(1 + 1e-9);
        expect(b.longestVisibleMs.cautious).toBeLessThanOrEqual(b.longestVisibleMs.optimistic);
        expect(b.longestOutageMs.cautious).toBeGreaterThanOrEqual(b.longestOutageMs.optimistic);
      }
      expect(r.bothFraction.cautious).toBeLessThanOrEqual(r.bothFraction.optimistic);
      expect(r.neitherFraction.cautious).toBeGreaterThanOrEqual(r.neitherFraction.optimistic);
      expect(r.bothFraction.optimistic + r.neitherFraction.optimistic).toBeLessThanOrEqual(1 + 1e-9);
    }
  });

  it('handles always above and always below', () => {
    const up = mockMetrics([iv(0, 40, 'clear')], [iv(0, 40, 'blocked')], 40 * HOUR);
    expect(up.sun.visibleFraction).toEqual({ cautious: 1, optimistic: 1 });
    expect(up.sun.outageCount).toEqual({ cautious: 0, optimistic: 0 });
    expect(up.earth.visibleFraction).toEqual({ cautious: 0, optimistic: 0 });
    expect(up.earth.longestOutageMs.cautious).toBe(40 * HOUR);
  });
});

describe('mock events', () => {
  const list = [iv(0, 10, 'clear'), iv(10, 12, 'marginal'), iv(12, 20, 'blocked'), iv(20, 22, 'marginal'), iv(22, 40, 'clear')];

  it('gives the next set and rise as ranges', () => {
    const { rise, set } = mockNextEvents(list, 0, 100 * HOUR);
    expect(set).toEqual({ kind: 'set', earliestMs: 10 * HOUR, latestMs: 12 * HOUR });
    expect(rise).toEqual({ kind: 'rise', earliestMs: 20 * HOUR, latestMs: 22 * HOUR });
  });

  it('returns null when no transition is inside the search limit', () => {
    expect(mockNextEvents(list, 0, 5 * HOUR)).toEqual({ rise: null, set: null });
    expect(mockNextEvents([iv(0, 40, 'clear')], 0, 100 * HOUR)).toEqual({ rise: null, set: null });
  });

  it('does not invent an event from a marginal interval at the window edge', () => {
    expect(mockNextEvents([iv(0, 5, 'marginal'), iv(5, 40, 'clear')], 0, 100 * HOUR).rise).toBeNull();
    expect(mockNextEvents([iv(0, 5, 'blocked'), iv(5, 8, 'marginal'), iv(8, 40, 'blocked')], 0, 100 * HOUR)).toEqual({
      rise: null,
      set: null,
    });
  });
});

describe('both row and event list', () => {
  const sun = [iv(0, 10, 'clear'), iv(10, 12, 'marginal'), iv(12, 20, 'blocked'), iv(20, 22, 'marginal'), iv(22, 40, 'clear')];
  const earth = [iv(0, 16, 'blocked'), iv(16, 18, 'marginal'), iv(18, 40, 'clear')];

  it('is clear only where both are clear and blocked where either is blocked', () => {
    expect(bothIntervals(sun, earth).map((b) => [b.startMs / HOUR, b.endMs / HOUR, b.state])).toEqual([
      [0, 20, 'blocked'],
      [20, 22, 'marginal'],
      [22, 40, 'clear'],
    ]);
  });

  it('agrees with the both-visible metric', () => {
    const both = bothIntervals(sun, earth);
    const clear = both.filter((b) => b.state === 'clear').reduce((a, b) => a + b.endMs - b.startMs, 0);
    expect(clear / (40 * HOUR)).toBeCloseTo(mockMetrics(sun, earth, 40 * HOUR).bothFraction.cautious);
  });

  it('lists every rise and set in order', () => {
    expect(mockAllEvents(sun).map((e) => [e.kind, e.earliestMs / HOUR])).toEqual([
      ['set', 10],
      ['rise', 20],
    ]);
    expect(mockAllEvents(earth)).toEqual([{ kind: 'rise', earliestMs: 16 * HOUR, latestMs: 18 * HOUR }]);
  });
});

describe('mock event finder', () => {
  const site = { siteId: 'site-a', landerClass: 'medium' as const, marginDeg: MARGIN };
  const end = START + 200 * DAY; // long enough for more than four monthly sunrises
  const find = mockEventFinder(site, START, end);

  it('always steps forward, and lands on a real state boundary', () => {
    let t = START;
    for (let i = 0; i < 4; i++) {
      const next = find('sun', 'rise', t, end);
      expect(next).not.toBeNull();
      expect(next!).toBeGreaterThan(t);
      expect(stateOf(mockClearanceDeg('sun', 'site-a', next! - 2000), MARGIN)).toBe('blocked');
      expect(stateOf(mockClearanceDeg('sun', 'site-a', next! + 2000), MARGIN)).toBe('marginal');
      t = next!;
    }
  });

  it('returns null when nothing is left before the limit', () => {
    expect(find('sun', 'rise', START, START + 60_000)).toBeNull();
  });
});

describe('mock scoring', () => {
  const metricsWith = (cautious: number, optimistic: number) =>
    mockMetrics(
      [iv(0, cautious, 'clear'), iv(cautious, optimistic, 'marginal'), iv(optimistic, 100, 'blocked')],
      [iv(0, 100, 'clear')],
      100 * HOUR,
    );

  it('is Confirmed when the cautious bound passes', () => {
    expect(mockEvaluate({ constraints: { minSunFraction: 0.5 } }, metricsWith(60, 70))).toBe('Confirmed');
  });

  it('is Possible when only the optimistic bound passes', () => {
    expect(mockEvaluate({ constraints: { minSunFraction: 0.5 } }, metricsWith(40, 70))).toBe('Possible');
  });

  it('is Fail when neither bound passes', () => {
    expect(mockEvaluate({ constraints: { minSunFraction: 0.5 } }, metricsWith(20, 30))).toBe('Fail');
  });

  it('checks only the constraints that are set', () => {
    const checks = mockConstraintChecks({ maxDarknessMs: 50 * HOUR }, metricsWith(40, 70));
    expect(checks).toHaveLength(1);
    expect(checks[0]).toMatchObject({ key: 'maxDarknessMs', passCautious: false, passOptimistic: true });
  });

  it('ships the four Part 8 profiles, each labelled example', () => {
    expect(EXAMPLE_PROFILES.map((p) => p.id)).toEqual([
      'short-sortie',
      'long-duration',
      'comms-critical',
      'survive-the-night',
    ]);
    expect(EXAMPLE_PROFILES.every((p) => p.example)).toBe(true);
  });

  it('delay explorer matches a direct calculation for each start date', () => {
    const site = { siteId: 'site-a', landerClass: 'medium' as const, marginDeg: MARGIN };
    const points = mockDelayExplorer(site, [START, START + 60 * DAY], 14 * DAY);
    expect(points).toHaveLength(61);
    for (const p of [points[0], points[17], points[60]]) {
      const s = { siteId: 'site-a', landerClass: 'medium' as const, startMs: p.startMs, durationMs: 14 * DAY };
      const direct = mockMetrics(mockIntervals('sun', s, MARGIN), [], s.durationMs);
      expect(p.sunFractionCautious).toBeCloseTo(direct.sun.visibleFraction.cautious, 4);
      expect(Math.abs(p.longestDarknessMs - direct.sun.longestOutageMs.cautious)).toBeLessThan(5000);
    }
  });
});

describe('mock layer boundaries', () => {
  it('is labelled Mock data', () => {
    expect(MOCK_LABEL).toBe('Mock data');
  });

  it('is not imported by anything in src/core', () => {
    const files = import.meta.glob('../core/*.ts', { query: '?raw', import: 'default', eager: true });
    expect(Object.keys(files).length).toBeGreaterThan(3);
    for (const [name, text] of Object.entries(files)) {
      expect(text as string, name).not.toMatch(/from ['"][^'"]*mock/);
    }
  });
});
