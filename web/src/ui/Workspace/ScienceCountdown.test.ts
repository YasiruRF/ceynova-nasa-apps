import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createClock } from '../../core/clock';
import { clearEphemerisCache } from '../../core/ephemeris';
import { eventsFromIntervals } from '../../core/events';
import { MARGIN_DEG } from '../../core/config';
import type { HorizonProfile, Interval, IntervalsResult, LanderClass, Scenario, Site } from '../../core/types';
import { createGeometricHorizon } from '../../core/observer';
import { createScienceStore, type ComputeFn, type ScienceStore } from '../../data/science';
import { resolveCustomSite } from '../SitePicker/customSite';
import { ScienceCountdown } from './ScienceCountdown';

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const site: Site = { id: 'a', name: 'Fixture', latDeg: 0, lonDegEast: 0, tier: 'geometric',
  category: 'fixture', coordKind: 'fixture', coordSource: 'synthetic', coordNote: '', verified: false };
const scenario: Scenario = { siteId: 'a', landerClass: 'medium', startMs: 0, durationMs: 10000 };
const iv = (startMs: number, endMs: number, state: Interval['state']): Interval =>
  ({ startMs, endMs, state, startsBeforeWindow: false, endsAfterWindow: false });
const clear: IntervalsResult = { intervals: [iv(0, 10000, 'clear')], gaps: [] };
const missing: IntervalsResult = { intervals: [iv(0, 3000, 'blocked'), iv(5000, 10000, 'clear')],
  gaps: [{ startMs: 3000, endMs: 5000, reason: 'ephemeris_gap' }] };
function store(compute: ComputeFn, tier: Site['tier'] = 'geometric', fetchHorizonJson = async (): Promise<unknown> => null) {
  const science = createScienceStore({ compute, fetchHorizonJson });
  science.setSites([{ ...site, tier }]); return science;
}
function html(science: ScienceStore, tMs = 1000, s = scenario) {
  const clock = createClock({ windowStartMs: s.startMs, windowEndMs: s.startMs + s.durationMs, tMs });
  try { return renderToStaticMarkup(createElement(ScienceCountdown, { clock, science, scenario: s })); }
  finally { clock.dispose(); }
}
function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => { resolve = r; });
  return { promise, resolve };
}
function profile(cls: LanderClass = 'medium', height = 2) {
  return { format: 2, site_id: 'a', lander_class: cls, lat_deg: 0, lon_deg_east: 0,
    ground_elevation_m: -100, observer_height_m: height, n: 4, az_step_deg: 90,
    elevation_deg: [1, 2, 3, 4], valid: [1, 1, 1, 1], partial: false,
    az_zero: 'north', az_direction: 'clockwise', max_range_km: 30,
    method: 'great-circle ray march, curvature included', generated_utc: '2026-11-15T00:00:00Z',
    dem: { frame: 'MOON_ME', resolution_m: 20, product: 'synthetic', retrieved_utc: '2026-11-15' } };
}

describe('Workspace → countdown → events integration (component HTML, not interactive browser proof)', () => {
  beforeEach(() => clearEphemerisCache());
  it('preserves the minimal reproduction and clips intervals AND gaps in the store', async () => {
    const compute = vi.fn<ComputeFn>(async (_s, _h, _m, _o, body) => body === 'sun' ? missing : clear);
    const science = store(compute);
    expect(html(science)).toContain('calculating'); await tick();
    const result = science.scenario(scenario)!;
    expect(eventsFromIntervals(result.sunResult, 1000, 10000, result.marginDeg).rise)
      .toMatchObject({ status: 'incomplete', reason: 'data_gap' });
    const markup = html(science);
    expect(markup).toContain('data missing for part of this period');
    expect(markup).toContain('No Earthset before your mission ends');
    expect(markup).not.toContain('outside the computed window');
    expect(html(science, 4000)).toContain('Sun: data unavailable (ephemeris gap)');
    expect(html(science, 10000)).toContain('outside the computed window');
    const clipped = science.scenario({ ...scenario, startMs: 2000, durationMs: 4000 })!;
    expect(clipped.sunResult.gaps).toEqual(missing.gaps);
    expect(clipped.sun.map((x) => [x.startMs, x.endMs])).toEqual([[2000, 3000], [5000, 6000]]);
    expect(clipped.metrics.sun.status).toBe('incomplete');
    expect(clipped.metrics.sun.values).toBeNull();
    expect(clipped.metrics.earth.status).toBe('complete');
    expect(clipped.metrics.combined.status).toBe('incomplete');
    expect(compute).toHaveBeenCalledTimes(2);
  });
  it('keeps Earth available while Sun is pending, then shows an error until an explicit successful retry', async () => {
    const sun = deferred<IntervalsResult>();
    let fail = false, recovering = false;
    const science = store(async (_s, _h, _m, _o, body) => {
      if (body === 'earth' || recovering) return clear;
      if (fail) throw Error('fixture offline');
      return sun.promise;
    });
    html(science); await tick();
    expect(html(science)).toContain('Sun: calculating');
    expect(html(science)).toContain('No Earthset before your mission ends');
    fail = true; science.retry(scenario); html(science); await tick();
    expect(html(science)).toContain('Sun: computation failed: fixture offline');
    expect(html(science)).toContain('No Earthset before your mission ends');
    sun.resolve(missing); await tick(); // Invalidated old success must not erase the error.
    expect(science.bodyState(scenario, 'sun').status).toBe('error');
    recovering = true; science.retry(scenario); html(science); await tick();
    expect(html(science)).not.toContain('computation failed');
    expect(science.scenario(scenario)!.metrics.sun.status).toBe('complete');
    const unknown = html(science, 1000, { ...scenario, siteId: 'unknown' });
    expect(unknown).toContain('provider unavailable');
    expect(unknown).not.toContain('calculating');
  });
  it('reports a malformed worker partition as a computation error without repairing holes or crashing the countdown', async () => {
    const science = store(async () => ({ intervals: missing.intervals, gaps: [] }));
    html(science); await tick();
    expect(html(science)).toContain('computation failed: intervals and gaps must partition');
    expect(science.bodyState(scenario, 'sun').status).toBe('error');
  });
  it('does not invalidate a confirmed next event because of a later gap', async () => {
    const science = store(async () => ({ intervals: [iv(0, 2000, 'blocked'), iv(2000, 2500, 'marginal'),
      iv(2500, 7000, 'clear')], gaps: [{ startMs: 7000, endMs: 10000, reason: 'terrain_gap' }] }));
    html(science); await tick();
    expect(html(science)).toContain('Sunrise in');
    expect(html(science)).not.toContain('data missing for part of this period');
  });
  it.each([[true, false, 8000], [false, true, 8000], [true, true, 6000]])(
    'keeps completeness independent (Sun gap %s, Earth gap %s)', async (sunGap, earthGap, combinedKnownMs) => {
      const earthMissing: IntervalsResult = { intervals: [iv(0, 6000, 'clear'), iv(8000, 10000, 'blocked')],
        gaps: [{ startMs: 6000, endMs: 8000, reason: 'terrain_gap' }] };
      const science = store(async (_s, _h, _m, _o, body) =>
        body === 'sun' ? sunGap ? missing : clear : earthGap ? earthMissing : clear);
      html(science); await tick();
      const result = science.scenario(scenario)!;
      expect(result.metrics.sun.status).toBe(sunGap ? 'incomplete' : 'complete');
      expect(result.metrics.earth.status).toBe(earthGap ? 'incomplete' : 'complete');
      expect(result.metrics.combined.coverage.knownMs).toBe(combinedKnownMs);
      for (const section of [result.metrics.sun, result.metrics.earth]) {
        expect(section.coverage.knownMs + section.coverage.missingMs).toBe(10000);
        expect(Object.values(section.knownDurationsMs).reduce((a, b) => a + b, 0)).toBe(section.coverage.knownMs);
        if (section.status === 'incomplete') expect(section.values).toBeNull();
      }
    });
  it.each([
    ['missing', async () => null, 'file missing'],
    ['network', async () => { throw Error('offline'); }, 'offline'],
    ['schema', async () => ({ ...profile(), format: 1 }), 'format 2'],
    ['site', async () => ({ ...profile(), site_id: 'other' }), 'selected site'],
    ['class', async () => profile('small'), 'lander class'],
    ['height', async () => profile('medium', 5), 'observer height'],
    ['coordinates', async () => ({ ...profile(), lat_deg: 1 }), 'coordinates'],
  ])('%s horizon is explicitly geometric using configured height, zero ground and actual margin', async (_name, fetcher, detail) => {
    const compute = vi.fn<ComputeFn>(async () => clear);
    const science = store(compute, 'terrain_20m', fetcher);
    expect(html(science)).toContain('Loading selected horizon');
    await tick(); html(science); await tick();
    const result = science.scenario(scenario)!;
    const h = science.horizon('a', 'medium')!;
    expect([h.groundElevationM, h.observerHeightM, h.resolutionM]).toEqual([0, 2, null]);
    expect(result.marginDeg).toBe(MARGIN_DEG.geometric);
    expect(result.tier).toBe('geometric');
    expect(html(science)).toContain('ground elevation assumed 0 m');
    expect(html(science)).toContain(detail);
    expect(compute.mock.calls[0][2]).toBe(MARGIN_DEG.geometric);
  });
  it('retains the custom backend-failure reason through the production fallback', async () => {
    const custom = await resolveCustomSite({ latDeg: -89, lonDegEast: 0 }, 'https://fixture.invalid', {
      fetchFn: async () => { throw Error('offline'); },
    }, 'large');
    const science = store(async () => clear);
    science.setSites([custom.site]); science.setProfile(custom.site.id, custom.profile, custom.note);
    const h = science.horizon(custom.site.id, 'large')!;
    expect(h.observerHeightM).toBe(5); expect(h.groundElevationM).toBe(0);
    expect(science.horizonState(custom.site.id, 'large')).toMatchObject({ reason: expect.stringContaining('Terrain data unavailable') });
  });
  it('isolates reverse site/class replies and rejects a stale fetch after custom coordinate/profile replacement', async () => {
    const small = deferred<unknown>(), large = deferred<unknown>(), old = deferred<unknown>();
    const science = createScienceStore({ compute: async () => clear,
      fetchHorizonJson: async (id, cls) => id === 'old' ? old.promise : cls === 'small' ? small.promise : large.promise });
    science.setSites([{ ...site, tier: 'terrain_20m' }, { ...site, id: 'old', tier: 'terrain_20m' }]);
    science.horizon('a', 'small'); science.horizon('a', 'large'); science.horizon('old', 'medium');
    large.resolve(profile('large', 5)); await tick();
    expect(science.horizon('a', 'large')!.observerHeightM).toBe(5);
    small.resolve(profile('small', 1.5)); await tick();
    expect(science.horizon('a', 'small')!.observerHeightM).toBe(1.5);
    expect(science.horizon('a', 'large')!.observerHeightM).toBe(5);
    const moved = { ...site, id: 'old', latDeg: 10 };
    science.setSites([moved]);
    const current = createGeometricHorizon(moved, 'medium', 2);
    science.setProfile('old', current, 'Updated custom point');
    old.resolve({ ...profile(), site_id: 'old' }); await tick();
    expect(science.horizon('old', 'medium')).toBe(current);
    expect(science.horizon('old', 'medium')!.latDeg).toBe(10);
  });
  it('ignores reverse compute completion after updating the same point/profile', async () => {
    const pending = deferred<IntervalsResult>(); let fresh = false;
    const science = store(async () => fresh ? clear : pending.promise);
    html(science); await tick();
    fresh = true;
    const updated: HorizonProfile = { ...createGeometricHorizon(site, 'medium', 2), groundElevationM: -100, resolutionM: 20 };
    science.setProfile('a', updated); html(science); await tick();
    pending.resolve(missing); await tick();
    expect(science.scenario(scenario)!.metrics.sun.status).toBe('complete');
    expect(science.horizon('a', 'medium')).toBe(updated);
  });
});
