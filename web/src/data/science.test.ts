import { describe, expect, it, vi } from 'vitest';
import type { Interval, Site } from '../core/types';
import { clearanceSeries, createScienceStore, tierOf, type ComputeFn } from './science';
import { createGeometricHorizon } from '../core/observer';

const H = 3_600_000;
const site = (id: string, tier: Site['tier']): Site => ({
  id, name: id, latDeg: -85, lonDegEast: 10, tier, category: 'c', coordKind: 'k', coordSource: 's', coordNote: '', verified: true,
});
const tick = () => new Promise((r) => setTimeout(r, 0));

/** Compute stub: clear for the first half of the requested window, blocked for the second. */
const half: ComputeFn = async (s) => {
  const mid = s.startMs + s.durationMs / 2;
  const iv = (startMs: number, endMs: number, state: Interval['state']): Interval => ({ startMs, endMs, state, startsBeforeWindow: false, endsAfterWindow: false });
  return { intervals: [iv(s.startMs, mid, 'clear'), iv(mid, s.startMs + s.durationMs, 'blocked')], gaps: [] };
};

describe('science store', () => {
  it('returns null while computing, then the result, and tells subscribers', async () => {
    const compute = vi.fn(half);
    const store = createScienceStore({ compute, fetchHorizonJson: async () => null });
    store.setSites([site('a', 'geometric')]);
    const cb = vi.fn();
    store.subscribe(cb);
    const s = { siteId: 'a', landerClass: 'medium' as const, startMs: 0, durationMs: 10 * H };
    expect(store.scenario(s)).toBeNull();
    await tick();
    expect(cb).toHaveBeenCalled();
    const r = store.scenario(s)!;
    expect(r.tier).toBe('geometric');
    expect(r.metrics.sun.status).toBe('complete');
    if (r.metrics.sun.status === 'complete') expect(r.metrics.sun.values.visibleFraction.cautious).toBe(0.5);
    expect(compute).toHaveBeenCalledTimes(2); // one job per body
    expect(store.scenario(s)).toBe(r); // cached
  });

  it('answers a window inside a computed one by clipping, without a new job', async () => {
    const compute = vi.fn(half);
    const store = createScienceStore({ compute, fetchHorizonJson: async () => null });
    store.setSites([site('a', 'geometric')]);
    store.scenario({ siteId: 'a', landerClass: 'medium', startMs: 0, durationMs: 10 * H }, ['sun']);
    await tick();
    const r = store.scenario({ siteId: 'a', landerClass: 'medium', startMs: 4 * H, durationMs: 2 * H }, ['sun'])!;
    expect(compute).toHaveBeenCalledTimes(1);
    expect(r.sun.map((i) => [i.startMs, i.endMs, i.state])).toEqual([[4 * H, 5 * H, 'clear'], [5 * H, 6 * H, 'blocked']]);
  });

  it('maps the DEM resolution of a horizon to its tier, including the 60 m tier (T5.11)', () => {
    expect(tierOf({ resolutionM: null })).toBe('geometric');
    expect(tierOf({ resolutionM: 20 })).toBe('terrain_20m');
    expect(tierOf({ resolutionM: 59.2252938 })).toBe('terrain_60m'); // SLDEM2015 patch cell
    expect(tierOf({ resolutionM: 60 })).toBe('terrain_60m'); // LDEM_60S_60MPP_ADJ
    expect(tierOf({ resolutionM: 80 })).toBe('terrain_80m');
  });

  it('computes a terrain site with a missing horizon file as geometric, and says so', async () => {
    const store = createScienceStore({ compute: half, fetchHorizonJson: async () => null });
    store.setSites([site('t', 'terrain_20m')]);
    expect(store.horizon('t', 'medium')).toBeNull();
    await tick();
    expect(tierOf(store.horizon('t', 'medium')!)).toBe('geometric');
    const s = { siteId: 't', landerClass: 'medium' as const, startMs: 0, durationMs: H };
    store.scenario(s);
    await tick();
    expect(store.scenario(s)!.tier).toBe('geometric');
  });

  it('retains a computation error until explicit retry', async () => {
    let fail = true;
    const store = createScienceStore({
      compute: (...a) => (fail ? Promise.reject(new Error('boom')) : half(...a)),
      fetchHorizonJson: async () => null,
    });
    store.setSites([site('a', 'geometric')]);
    const s = { siteId: 'a', landerClass: 'medium' as const, startMs: 0, durationMs: H };
    store.scenario(s);
    await tick();
    expect(store.error()).toBe('boom');
    fail = false;
    expect(store.bodyState(s, 'sun')).toMatchObject({ status: 'error', message: 'boom' });
    store.retry(s);
    store.scenario(s);
    await tick();
    expect(store.scenario(s)).not.toBeNull();
  });

  it('returns null for an unknown site', () => {
    const store = createScienceStore({ compute: half, fetchHorizonJson: async () => null });
    expect(store.scenario({ siteId: 'nope', landerClass: 'medium', startMs: 0, durationMs: H })).toBeNull();
  });
});

describe('clearanceSeries', () => {
  it('is upper-limb clearance on a flat horizon and NaN where no ephemeris is loaded', () => {
    const h = createGeometricHorizon({ id: 'eq', latDeg: 0, lonDegEast: 0 }, 'medium', 0);
    const overhead = { sunUnit: [1, 0, 0] as [number, number, number], sunDistKm: 1.496e8, earthKm: [4e5, 0, 0] as [number, number, number] };
    const s = clearanceSeries('sun', h, 0, 2 * H, H, (t) => (t === H ? null : overhead));
    expect(s.tMs.length).toBe(3);
    expect(s.clearanceDeg[0]).toBeCloseTo(90.266, 2);
    expect(Number.isNaN(s.clearanceDeg[1])).toBe(true);
  });
});
