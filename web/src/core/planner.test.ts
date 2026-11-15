import { describe, expect, it } from 'vitest';
import {
  GEOMETRIC_WARNING, applyPreset, buildOpsSchedule, candidateSites, classify, classifyDay, classifyDayFull, decodePlan, defaultPlanner, edit, encodePlan,
  findTopLaunchWindows, formatMissionBrief, formatTime, rankSites, regionOf, triage, type MissionPlanState,
} from './planner';
import type { DelayPoint, Interval, MetricsResult, Site } from './types';

const H = 3_600_000, D = 24 * H, T0 = Date.UTC(2026, 11, 1);
const iv = (startMs: number, endMs: number, state: Interval['state']): Interval => ({ startMs, endMs, state, startsBeforeWindow: false, endsAfterWindow: false });
const pair = (c: number, o: number) => ({ cautious: c, optimistic: o });
const metrics = (sun: [number, number], dark: [number, number], earth: [number, number]): MetricsResult =>
  ({
    sun: { status: 'complete', values: { visibleFraction: pair(...sun), longestOutageMs: pair(dark[0] * H, dark[1] * H) } },
    earth: { status: 'complete', values: { visibleFraction: pair(...earth), longestOutageMs: pair(0, 0) } },
    combined: { status: 'complete', values: { bothVisibleFraction: pair(0.4, 0.5) } },
  }) as unknown as MetricsResult;
const point = (i: number, sunC: number, dark: number, marginalFrac = 0): DelayPoint => {
  const span = 14 * D;
  return { startMs: T0 + i * D, endMs: T0 + i * D + span, status: 'complete', sunFractionCautious: sunC, longestDarknessMs: dark * H,
    knownDurationsMs: { clear: sunC * span, marginal: marginalFrac * span, blocked: (1 - sunC - marginalFrac) * span } } as unknown as DelayPoint;
};
const site = (id: string, lat: number, lon: number, tier: Site['tier'] = 'terrain_20m'): Site => ({ id, name: id, latDeg: lat, lonDegEast: lon, tier } as Site);

describe('presets and limits', () => {
  it('applies a preset and turns hand edits into a custom spec', () => {
    const s = applyPreset(defaultPlanner(T0), 'micro_rover_3d');
    expect([s.durationDays, s.minSunPct, s.maxDarknessHrs, s.minEarthPct]).toEqual([3, 55, 24, 40]);
    expect(edit(s, { minSunPct: 60 }).presetId).toBe('custom');
  });
});

describe('classify (cautious first)', () => {
  const s = defaultPlanner(T0); // 65% Sun, 48 h dark, 50% Earth
  it('Confirmed only when every limit passes on the cautious reading', () => {
    expect(classify(s, metrics([0.7, 0.8], [10, 5], [0.6, 0.7]))?.outcome).toBe('Confirmed');
  });
  it('Possible when only the optimistic reading passes', () => {
    expect(classify(s, metrics([0.6, 0.7], [10, 5], [0.6, 0.7]))?.outcome).toBe('Possible');
  });
  it('Fail when even the optimistic reading misses', () => {
    expect(classify(s, metrics([0.5, 0.6], [10, 5], [0.6, 0.7]))?.outcome).toBe('Fail');
    expect(classify(s, metrics([0.7, 0.8], [60, 50], [0.6, 0.7]))?.outcome).toBe('Fail');
  });
  it('ignores the Earth limit when a relay is assumed', () => {
    const m = metrics([0.7, 0.8], [10, 5], [0.1, 0.2]);
    expect(classify(s, m)?.outcome).toBe('Fail');
    const r = classify({ ...s, comms: 'relay' }, m);
    expect(r?.outcome).toBe('Confirmed');
    expect(r?.checks.map((c) => c.key)).toEqual(['sun', 'darkness']);
  });
  it('returns null for incomplete metrics', () => {
    expect(classify(s, { sun: { status: 'incomplete' } } as unknown as MetricsResult)).toBeNull();
  });
});

describe('sites', () => {
  it('maps regions and filters candidates', () => {
    const a = site('a', -89.9, 129), b = site('b', 0.7, 23.5, 'geometric'), c = site('c', -45, 177, 'geometric');
    expect([regionOf(a), regionOf(b), regionOf(c)]).toEqual(['south-pole', 'near-side', 'far-side']);
    expect(candidateSites({ ...defaultPlanner(T0), region: 'south-pole' }, [a, b, c])).toEqual([a]);
    expect(candidateSites({ ...defaultPlanner(T0), includeFlat: false }, [a, b, c])).toEqual([a]);
  });
  it('ranks by outcome then score and counts the triage', () => {
    const s = defaultPlanner(T0);
    const mk = (id: string, m: MetricsResult) => ({ site: site(id, -89, 0), startMs: T0, reading: classify(s, m)!, score: classify(s, m)!.sunPct.cautious });
    const picks = [mk('fail', metrics([0.1, 0.2], [10, 5], [0.9, 0.9])), mk('ok', metrics([0.7, 0.8], [10, 5], [0.6, 0.7])), mk('maybe', metrics([0.6, 0.7], [10, 5], [0.6, 0.7]))];
    expect(rankSites(picks).map((p) => p.site.id)).toEqual(['ok', 'maybe', 'fail']);
    expect(triage(picks)).toEqual({ Confirmed: 1, Possible: 1, Fail: 1 });
  });
});

describe('Earth checked on every start day', () => {
  const lim = { minSunPct: 60, maxDarknessHrs: 48, durationDays: 14, minEarthPct: 50, comms: 'dte' as const };
  it('downgrades a day whose Earth share misses the limit and shortens the slip buffer', () => {
    const sun = [point(0, 0.9, 6), point(1, 0.9, 6), point(2, 0.9, 6)];
    const earth = [point(0, 0.8, 6), point(1, 0.8, 6), point(2, 0.1, 6)];
    expect(classifyDayFull(lim, sun[2], earth[2]).cls).toBe('Fail');
    expect(classifyDayFull(lim, sun[0], earth[0]).cls).toBe('Confirmed');
    const w = findTopLaunchWindows(sun, lim, 3, undefined, earth);
    expect(w[0].slipBufferDays).toBeLessThanOrEqual(1);
  });
});

describe('findTopLaunchWindows', () => {
  const lim = { minSunPct: 60, maxDarknessHrs: 48, durationDays: 14 };
  it('classifies a day with the optimistic Sun share', () => {
    expect(classifyDay(lim, point(0, 0.7, 10)).cls).toBe('Confirmed');
    expect(classifyDay(lim, point(0, 0.55, 10, 0.1)).cls).toBe('Possible');
    expect(classifyDay(lim, point(0, 0.7, 60)).cls).toBe('Fail');
    expect(classifyDay(lim, { ...point(0, 0.7, 10), status: 'incomplete' } as unknown as DelayPoint).cls).toBe('Incomplete');
  });
  it('picks the most slack in each contiguous run and ranks runs by slack', () => {
    const series = [point(0, 0.9, 6), point(1, 0.95, 6), point(2, 0.9, 6), point(3, 0.3, 6), point(4, 0.7, 40), point(5, 0.7, 40)];
    const w = findTopLaunchWindows(series, lim);
    expect(w).toHaveLength(2);
    expect(w[0].startEpochUtc).toBe(T0 + D); // run 0-2, best day is index 1
    expect(w[0].slipBufferDays).toBe(1);
    expect(w[1].startEpochUtc).toBe(T0 + 4 * D);
    expect(w[1].slipBufferDays).toBe(1);
    expect(w.every((x) => x.outcome === 'Confirmed')).toBe(true);
  });
  it('limits to topN and returns none when nothing is Confirmed', () => {
    const many = Array.from({ length: 12 }, (_, i) => (i % 2 === 0 ? point(i, 0.9, 6) : point(i, 0.1, 6)));
    expect(findTopLaunchWindows(many, lim, 3)).toHaveLength(3);
    expect(findTopLaunchWindows([point(0, 0.1, 6)], lim)).toEqual([]);
  });
  it('drops candidates whose line of sight to Earth is too low, keeps unchecked ones', () => {
    const series = [point(0, 0.9, 6), point(1, 0.1, 6), point(2, 0.8, 6)];
    const r = findTopLaunchWindows(series, { ...lim, minEarthPct: 50, comms: 'dte' }, 3, (t) => (t === T0 ? pair(10, 20) : undefined));
    expect(r.map((x) => x.startEpochUtc)).toEqual([T0 + 2 * D]);
    expect(r[0].earthPct).toBeNull();
    const relay = findTopLaunchWindows(series, { ...lim, minEarthPct: 50, comms: 'relay' }, 3, () => pair(1, 1));
    expect(relay).toHaveLength(2);
  });
});

describe('buildOpsSchedule', () => {
  const end = T0 + 10 * D;
  // Sun clear 0-4 d and 6-10 d; Earth clear 2-7 d.
  const sun = [iv(T0, T0 + 4 * D, 'clear'), iv(T0 + 4 * D, T0 + 6 * D, 'blocked'), iv(T0 + 6 * D, end, 'clear')];
  const earth = [iv(T0, T0 + 2 * D, 'blocked'), iv(T0 + 2 * D, T0 + 7 * D, 'clear'), iv(T0 + 7 * D, end, 'blocked')];
  const s = buildOpsSchedule(sun, earth, T0, end, 48);
  it('builds the four states and merges neighbours', () => {
    expect(s.segments.map((g) => g.state)).toEqual(['autonomous', 'nominal', 'battery', 'nominal', 'autonomous']);
    expect(s.segments[0].startMs).toBe(T0);
    expect(s.segments[s.segments.length - 1].endMs).toBe(end);
  });
  it('totals the hours per state', () => {
    expect(s.stateDurationsHours).toEqual({ nominal: 3 * 24, autonomous: 5 * 24, battery: 2 * 24, hibernation: 0 });
  });
  it('finds the longest darkness and blackout with the thermal margin', () => {
    expect(s.longestDarknessEvent).toMatchObject({ startMs: T0 + 4 * D, endMs: T0 + 6 * D, durationHrs: 48, marginHrs: 0 });
    expect(s.thermalLimitExceeded).toBe(false);
    expect(s.longestEarthBlackoutEvent).toMatchObject({ startMs: T0 + 7 * D, endMs: end });
    expect(buildOpsSchedule(sun, earth, T0, end, 24).thermalLimitExceeded).toBe(true);
  });
  it('counts marginal as not available (cautious)', () => {
    const r = buildOpsSchedule([iv(T0, end, 'marginal')], [iv(T0, end, 'clear')], T0, end, 10);
    expect(r.segments).toHaveLength(1);
    expect(r.segments[0].state).toBe('battery');
  });
});

describe('time and permalink', () => {
  it('formats UTC and Colombo time', () => {
    expect(formatTime(Date.UTC(2026, 11, 1, 20, 0))).toBe('2026-12-01 20:00 UTC');
    expect(formatTime(Date.UTC(2026, 11, 1, 20, 0), 'colombo')).toBe('2026-12-02 01:30 UTC+5:30');
  });
  it('round-trips the plan and drops malformed values', () => {
    const s = { ...applyPreset(defaultPlanner(T0, 'custom:-89.9:129.5'), 'sustained_base_28d'), maxSlopeDeg: 8, windowStartMs: T0 + 5 * D, comms: 'relay' as const, region: 'south-pole' as const };
    expect(decodePlan(encodePlan(s), 0)).toEqual(s);
    const bad = decodePlan('su.500~dk.abc~r.mars~s.bad id~c.x~d.99', T0)!;
    expect([bad.minSunPct, bad.maxDarknessHrs, bad.region, bad.siteId, bad.comms, bad.durationDays]).toEqual([65, 48, 'any', null, 'dte', 14]);
    expect(decodePlan(null, T0)).toBeNull();
  });
});

describe('formatMissionBrief', () => {
  const req = defaultPlanner(T0, 'x');
  const reading = classify(req, metrics([0.7, 0.8], [10, 5], [0.6, 0.7]))!;
  const sched = buildOpsSchedule([iv(T0, T0 + 14 * D, 'clear')], [iv(T0, T0 + 14 * D, 'clear')], T0, T0 + 14 * D, 48);
  const plan = (tier: Site['tier']): MissionPlanState => ({ req, site: { name: 'Test site', latDeg: -89.9, lonDegEast: 129.2, tier, tierLabel: tier }, windowStartMs: T0, windowEndMs: T0 + 14 * D, slipBufferDays: 2, reading });
  const FORBIDDEN = /sunlit|power available|communication|landing safe|\bbetter\b|\bbest\b/i;
  it('carries the limits, cautious and optimistic values, provenance and the link', () => {
    const t = formatMissionBrief(plan('terrain_20m'), sched, 'https://x.test/?p=1');
    for (const s of ['Test site', 'Sun above terrain horizon', 'line of sight to Earth', 'Both Sun and Earth visible', 'Confirmed', '+2 d', 'derived', 'assumption', 'https://x.test/?p=1', '70%', '80%']) expect(t).toContain(s);
    expect(t).not.toContain(GEOMETRIC_WARNING);
    expect(t).not.toMatch(FORBIDDEN);
  });
  it('warns for a geometric site', () => {
    const t = formatMissionBrief(plan('geometric'), sched, 'u');
    expect(t).toContain(GEOMETRIC_WARNING);
    expect(t).not.toMatch(FORBIDDEN);
  });
});
