import { afterEach, describe, expect, it, vi } from 'vitest';
import { INTERVAL_LIMITS, MARGIN_DEG } from './config';
import { skyOf } from './geometry';
import * as observer from './observer';
import type { BodyName, HorizonProfile, IntervalsResult, Sky, VisibilityContext } from './types';
import { clearance, diskFraction, intervals, intervalsFromSky, visState } from './visibility';
import { parseHorizonProfile } from '../data/horizon';
// @ts-ignore Node builtins are test-only, following observer.production.test.ts.
import * as fs from 'node:fs';
// @ts-ignore
import * as path from 'node:path';
declare const __dirname: string;

const site = { id: 'synthetic', latDeg: -85, lonDegEast: 30 };
const profile = () => observer.createGeometricHorizon(site, 'medium', 2);
const sky = (c: number, azDeg = 0): Sky => ({ elDeg: c - 1, angRadDeg: 1, azDeg, distKm: 100000 });
const originalLimits = { ...INTERVAL_LIMITS };
afterEach(() => { Object.assign(INTERVAL_LIMITS, originalLimits); vi.restoreAllMocks(); });

function partition(result: IntervalsResult, startMs: number, endMs: number): void {
  const pieces = [...result.intervals, ...result.gaps].sort((a, b) => a.startMs - b.startMs);
  expect(pieces[0].startMs).toBe(startMs);
  expect(pieces.at(-1)!.endMs).toBe(endMs);
  pieces.forEach((p, i) => {
    expect(p.endMs).toBeGreaterThan(p.startMs);
    if (i > 0) expect(p.startMs).toBe(pieces[i - 1].endMs);
  });
  for (const list of [result.intervals, result.gaps]) {
    list.forEach((p, i) => { if (i > 0) expect(p.startMs).toBeGreaterThanOrEqual(list[i - 1].endMs); });
  }
}
const boundaries = (r: IntervalsResult) => r.intervals.slice(0, -1).map((i) => i.endMs);
function near(actual: number[], expected: number[], tolerance = 1000): void {
  expect(actual).toHaveLength(expected.length);
  actual.forEach((x, i) => expect(Math.abs(x - expected[i])).toBeLessThanOrEqual(tolerance));
}

describe('visibility scalar functions', () => {
  it('uses upper limb and both strict margin thresholds, including equality', () => {
    expect(clearance(sky(2), profile())).toBe(2);
    expect([-0.26, -0.25, 0, 0.25, 0.26].map((c) => visState(c, 0.25)))
      .toEqual(['blocked', 'marginal', 'marginal', 'marginal', 'clear']);
    expect(visState(0, 0)).toBe('marginal');
    expect(visState(null, 0.25)).toBeNull();
    expect(() => visState(NaN, 0.25)).toThrow();
    expect(() => visState(0, -1)).toThrow();
  });

  it('interpolates linearly, wraps at 360, and uses only contributing valid samples', () => {
    const h = profile(); h.elevationDeg[719] = 2; h.elevationDeg[0] = 4;
    expect(clearance(sky(10, 359.75), h)).toBe(7);
    expect(clearance(sky(10, -0.25), h)).toBe(7);
    expect(clearance(sky(10, 360), h)).toBe(6);
    h.valid[1] = 0; h.elevationDeg[1] = -100; // Stored lower bound must never be used.
    expect(clearance(sky(10, 0), h)).toBe(6);
    expect(clearance(sky(10, 0.01), h)).toBeNull();
    expect(clearance(sky(10, 0.5), h)).toBeNull();
    expect(clearance(sky(10, 0.75), h)).toBeNull();
    expect(clearance(sky(10, 1), h)).toBe(10);
    h.valid[0] = 0;
    expect(clearance(sky(10, 359.75), h)).toBeNull();
  });

  it('uses the circular-segment disk formula at and beyond limb boundaries', () => {
    expect(diskFraction(-2, 0, 1)).toBe(0);
    expect(diskFraction(-1, 0, 1)).toBe(0);
    expect(diskFraction(0, 0, 1)).toBe(0.5);
    expect(diskFraction(1, 0, 1)).toBe(1);
    expect(diskFraction(2, 0, 1)).toBe(1);
    expect(diskFraction(0.5, 0, 1)).toBeCloseTo((Math.acos(-0.5) + 0.5 * Math.sqrt(0.75)) / Math.PI, 14);
    expect(diskFraction(0.5, 0, 1) + diskFraction(-0.5, 0, 1)).toBeCloseTo(1, 14);
    for (const args of [[NaN, 0, 1], [0, Infinity, 1], [0, 0, 0], [0, 0, -1]]) {
      expect(() => diskFraction(args[0], args[1], args[2])).toThrow();
    }
  });

  it('keeps a zero-weight invalid neighbour out of an exact fractional knot', () => {
    const h = { ...profile(), n: 3600, azStepDeg: 0.1, elevationDeg: new Float32Array(3600), valid: new Uint8Array(3600).fill(1) };
    h.valid[4] = 0;
    expect(clearance(sky(2, 3 * h.azStepDeg), h)).toBe(2);
    expect(clearance(sky(2, 3 * h.azStepDeg + 0.00001), h)).toBeNull();
  });
});

describe('interval extraction from synthetic sky', () => {
  it.each([['clear', 2], ['blocked', -2], ['marginal', 0], ['marginal', 0.25], ['marginal', -0.25]] as const)
  ('handles always %s at clearance %f and window clipping', (state, c) => {
    const r = intervalsFromSky(0, 3600000, () => sky(c), profile(), 0.25);
    expect(r.gaps).toEqual([]);
    expect(r.intervals).toEqual([{ startMs: 0, endMs: 3600000, state, startsBeforeWindow: true,
      endsAfterWindow: true, startBoundary: 'window', endBoundary: 'window' }]);
    partition(r, 0, 3600000);
  });

  it('finds both increasing and decreasing threshold crossings with root-based durations', () => {
    for (const direction of [1, -1]) {
      const r = intervalsFromSky(0, 600000, (t) => sky(direction * (t - 300000) / 100000), profile(), 0.25);
      expect(r.intervals.map((i) => i.state)).toEqual(direction === 1 ? ['blocked', 'marginal', 'clear'] : ['clear', 'marginal', 'blocked']);
      near(boundaries(r), [275000, 325000]);
      expect(r.intervals[0].endBoundary).toBe('transition');
      expect(r.intervals[1].startsBeforeWindow).toBe(false);
      partition(r, 0, 600000);
    }
  });

  it('does not create zero-length intervals for exact endpoint crossings or zero margin', () => {
    const r = intervalsFromSky(0, 100000, (t) => sky(t / 100000), profile(), 0);
    expect(r.intervals.map((i) => i.state)).toEqual(['clear']);
    partition(r, 0, 100000);
  });

  it('unions explicit coverage; never calls at exclusive ends or inside known gaps', () => {
    const calls: number[] = [];
    const r = intervalsFromSky(0, 400000, (t) => {
      calls.push(t);
      if (!((t >= 10000 && t < 100000) || (t >= 200000 && t < 350000))) throw Error('unsampleable');
      return sky(2);
    }, profile(), 0.25, [
      { startMs: 250000, endMs: 350000 }, { startMs: 200000, endMs: 300000 },
      { startMs: 10000, endMs: 50000 }, { startMs: 50000, endMs: 100000 },
    ]);
    expect(calls.length).toBeGreaterThan(1);
    expect(r.gaps).toEqual([
      { startMs: 0, endMs: 10000, reason: 'ephemeris_gap' },
      { startMs: 100000, endMs: 200000, reason: 'ephemeris_gap' },
      { startMs: 350000, endMs: 400000, reason: 'ephemeris_gap' },
    ]);
    expect(r.intervals).toHaveLength(2);
    expect(r.intervals.every((i) => i.startBoundary === 'data_gap' && i.endBoundary === 'data_gap')).toBe(true);
    expect(r.intervals.every((i) => !i.startsBeforeWindow && !i.endsAfterWindow)).toBe(true);
    partition(r, 0, 400000);
  });

  it('returns all missing coverage without invoking the callback', () => {
    const callback = vi.fn(() => sky(2));
    const r = intervalsFromSky(0, 1000, callback, profile(), 0.25, []);
    expect(callback).not.toHaveBeenCalled();
    expect(r).toEqual({ intervals: [], gaps: [{ startMs: 0, endMs: 1000, reason: 'ephemeris_gap' }] });
  });

  it('localizes observed null periods and never invents transitions within them', () => {
    const r = intervalsFromSky(0, 100000, (t) => t >= 40000 && t < 60000 ? null : sky((t - 50000) / 10000), profile(), 0.25);
    expect(r.intervals.map((i) => i.state)).toEqual(['blocked', 'clear']);
    expect(r.gaps).toHaveLength(1);
    near([r.gaps[0].startMs, r.gaps[0].endMs], [40000, 60000]);
    expect(r.intervals[0].endBoundary).toBe('data_gap');
    expect(r.intervals[1].startBoundary).toBe('data_gap');
    partition(r, 0, 100000);
  });

  it('abandons root refinement when a new unavailable sample is encountered', () => {
    const r = intervalsFromSky(0, 600000,
      (t) => t >= 9900 && t < 10100 ? null : sky((t - 10000) / 100000), profile(), 0);
    expect(r.intervals.map((i) => i.state)).toEqual(['blocked', 'clear']);
    expect(r.gaps).toHaveLength(1);
    near([r.gaps[0].startMs, r.gaps[0].endMs], [9900, 10100], 200);
    expect(r.intervals[0].endBoundary).toBe('data_gap');
    partition(r, 0, 600000);
  });

  it('detects wrapping invalid terrain sectors, keeping clear periods separate', () => {
    const h = profile(); h.valid[0] = 0;
    const r = intervalsFromSky(0, 200000, (t) => sky(2, 359 + t / 100000), h, 0.25);
    expect(r.intervals.map((i) => i.state)).toEqual(['clear', 'clear']);
    expect(r.gaps).toHaveLength(1);
    expect(r.gaps[0].reason).toBe('terrain_gap');
    near([r.gaps[0].startMs, r.gaps[0].endMs], [50000, 150000]);
    partition(r, 0, 200000);
  });

  it('subdivides azimuth to detect a one-second gap sector inside an initial ten-minute bracket', () => {
    const h = profile(); h.valid[40] = 0; // azimuth 20 degrees; interpolation gap 19.5..20.5
    const r = intervalsFromSky(0, 60000, (t) => sky(2, 10 + t / 1000), h, 0.25);
    expect(r.gaps).toHaveLength(1);
    near([r.gaps[0].startMs, r.gaps[0].endMs], [9500, 10500], 200);
    partition(r, 0, 60000);
  });

  it('finds both margins around a short terrain valley even with blocked bracket endpoints', () => {
    const h = profile(); h.elevationDeg.fill(5); h.elevationDeg[40] = -5;
    const r = intervalsFromSky(0, 200000, (t) => sky(0, 10 + t / 10000), h, 0.25);
    expect(r.intervals.map((i) => i.state)).toEqual(['blocked', 'marginal', 'clear', 'marginal', 'blocked']);
    near(boundaries(r), [97375, 97625, 102375, 102625], 100);
    partition(r, 0, 200000);
  });

  it('uses ephemeris reason when both sources are unknown', () => {
    const h = profile(); h.valid.fill(0);
    const r = intervalsFromSky(0, 100000, (t) => t >= 20000 && t < 80000 ? null : sky(2), h, 0.25,
      [{ startMs: 0, endMs: 100000 }]);
    expect(r.intervals).toEqual([]);
    expect(r.gaps.map((g) => g.reason)).toEqual(['terrain_gap', 'ephemeris_gap', 'terrain_gap']);
    partition(r, 0, 100000);
  });

  it('finds short visibility periods and remains stable under shifted/refined grids', () => {
    const callback = (t: number) => sky(1 - ((t - 137000) / 8000) ** 2);
    const expected = [137000 - 8000 * Math.sqrt(1.25), 137000 - 8000 * Math.sqrt(0.75),
      137000 + 8000 * Math.sqrt(0.75), 137000 + 8000 * Math.sqrt(1.25)];
    const a = intervalsFromSky(0, 600000, callback, profile(), 0.25);
    const b = intervalsFromSky(1234, 601234, callback, profile(), 0.25);
    INTERVAL_LIMITS.bracketMs = 137000; INTERVAL_LIMITS.probeMs = 7000;
    const c = intervalsFromSky(0, 600000, callback, profile(), 0.25);
    for (const r of [a, b, c]) {
      expect(r.intervals.map((i) => i.state)).toEqual(['blocked', 'marginal', 'clear', 'marginal', 'blocked']);
      near(boundaries(r), expected);
    }
    near(boundaries(a), boundaries(b)); near(boundaries(a), boundaries(c));
  });

  it('refines grazing curvature and omits an isolated threshold touch', () => {
    for (const depth of [0, 0.0001]) {
      const r = intervalsFromSky(0, 300000, (t) => sky(0.25 + ((t - 123456) / 100000) ** 2 - depth), profile(), 0.25);
      if (depth === 0) expect(r.intervals.map((i) => i.state)).toEqual(['clear']);
      else {
        expect(r.intervals.map((i) => i.state)).toEqual(['clear', 'marginal', 'clear']);
        near(boundaries(r), [122456, 124456]);
      }
      partition(r, 0, 300000);
    }
  });

  it('propagates sampler exceptions and rejects malformed sky/profile/ranges', () => {
    expect(() => intervalsFromSky(0, 1000, () => { throw Error('programming error'); }, profile(), 0.25)).toThrow('programming error');
    expect(() => intervalsFromSky(0, 1000, () => sky(NaN), profile(), 0.25)).toThrow('invalid sky');
    expect(() => intervalsFromSky(1000, 0, () => sky(1), profile(), 0.25)).toThrow();
    expect(() => intervalsFromSky(0, 1000, () => sky(1), profile(), Infinity)).toThrow();
    expect(() => intervalsFromSky(0, 1000, () => sky(1), { ...profile(), n: 1 }, 0.25)).toThrow();
    expect(() => intervalsFromSky(0, 1000, () => sky(1), profile(), 0.25, [{ startMs: 10, endMs: 5 }])).toThrow();
    expect(() => intervalsFromSky(0, 1000, () => sky(1), { ...profile(), elevationDeg: undefined! }, 0.25)).toThrow();
  });

  it('handles a sub-millisecond duration and UTC epoch-sized boundaries without empty pieces', () => {
    const t = Date.UTC(2026, 10, 14);
    partition(intervalsFromSky(t, t + 0.5, () => sky(2), profile(), 0.25), t, t + 0.5);
    const r = intervalsFromSky(t, t + 600000, (s) => sky((s - t - 300000) / 100000), profile(), 0.25);
    near(boundaries(r), [t + 275000, t + 325000]);
    partition(r, t, t + 600000);
  });
});

describe('public observer and sampler binding', () => {
  const scenario = { siteId: site.id, startMs: 0, durationMs: 60000, landerClass: 'medium' as const };
  const sample = { sunUnit: [1, 0, 0] as [number, number, number], sunDistKm: 150000000, earthKm: [380000, 10000, 10000] as [number, number, number] };
  const context = (): VisibilityContext => ({ site, observerHeightM: 2, sampleAt: () => sample, coverageRanges: [{ startMs: 0, endMs: 60000 }] });

  it('rejects mismatched identity, coordinates, class, height and invalid inputs before sampling', () => {
    const sampler = vi.fn(() => sample);
    const c = { ...context(), sampleAt: sampler };
    for (const change of [
      { scenario: { ...scenario, siteId: 'other' } }, { scenario: { ...scenario, landerClass: 'small' as const } },
      { context: { ...c, site: { ...site, latDeg: -84 } } }, { context: { ...c, observerHeightM: 3 } },
      { horizon: { ...profile(), groundElevationM: NaN } }, { scenario: { ...scenario, durationMs: Infinity } },
    ]) expect(() => intervals('sun', change.scenario ?? scenario, change.horizon ?? profile(), 0.25, change.context ?? c)).toThrow();
    expect(sampler).not.toHaveBeenCalled();
  });

  it('resolves height exactly once, supports negative ground, and leaves errors visible', () => {
    const resolve = vi.spyOn(observer, 'resolveObserverAltitudeM');
    const h: HorizonProfile = { ...profile(), resolutionM: 20, groundElevationM: -1000 };
    const r = intervals('sun', scenario, h, 0.25, context());
    expect(resolve).toHaveBeenCalledTimes(1);
    expect(resolve.mock.results[0].value).toBe(-998);
    expect(r.gaps).toEqual([]);
    expect(intervals('sun', scenario, h, 0.25, { ...context(), sampleAt: () => null }).gaps[0].reason).toBe('ephemeris_gap');
    expect(() => intervals('sun', scenario, h, 0.25, { ...context(), sampleAt: () => { throw Error('broken sampler'); } })).toThrow('broken sampler');
    expect(() => intervals('sun', scenario, h, 0.25, { ...context(), sampleAt: () => ({ ...sample, sunDistKm: NaN }) })).toThrow();
    expect(() => intervals('sun', scenario, h, 0.25, { ...context(), coverageRanges: undefined! })).toThrow('explicit coverage');
  });

  const root = path.resolve(__dirname, '../../..');
  const catalogue = JSON.parse(fs.readFileSync(path.join(root, 'data/sites.json'), 'utf8'));
  it.each(['shackleton_rim', 'peak_near_shackleton', 'malapert_massif', 'im2_mons_mouton', 'apollo11'])
  ('matches direct sky classification for the migrated %s observer, both bodies', (id) => {
    const entry = catalogue.find((s: { id: string }) => s.id === id);
    const selected = { id, latDeg: entry.lat_deg, lonDegEast: entry.lon_deg_east };
    let h = observer.createGeometricHorizon(selected, 'medium', 2);
    if (id !== 'apollo11') {
      const doc = JSON.parse(fs.readFileSync(path.join(root, 'data', entry.horizon_files.medium), 'utf8'));
      const parsed = parseHorizonProfile(doc, { site: selected, landerClass: 'medium', observerHeightM: 2 });
      if (!parsed.ok) throw Error(parsed.detail);
      h = parsed.profile;
    }
    const margin = h.resolutionM === null ? MARGIN_DEG.geometric : MARGIN_DEG.terrain_20m;
    for (const body of ['sun', 'earth'] as BodyName[]) {
      const r = intervals(body, { ...scenario, siteId: id }, h, margin, { ...context(), site: selected });
      const direct = skyOf(body, sample, selected, h.groundElevationM + 2);
      expect(r.intervals.map((i) => i.state)).toEqual([visState(clearance(direct, h), margin)]);
      expect(r.gaps).toEqual([]);
      partition(r, 0, 60000);
    }
  });
});
