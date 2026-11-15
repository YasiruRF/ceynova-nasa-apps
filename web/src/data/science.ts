/**
 * Binds the real science modules to the app's data (replaces the T3.0 mock layer).
 *
 * Intervals are computed in the worker pool from the SPICE-generated ephemeris files and
 * the DEM-derived horizon profiles, one job per (site, lander class, body, window), and
 * cached. Panels read the cache synchronously: `scenario()` returns the result, or null
 * while it is being computed, and subscribers are told when a result arrives. A request
 * that lies inside an already computed window is answered by clipping, not recomputed
 * (Part 8: each delay-explorer start is an overlap query).
 *
 * The tier of a result is the tier that was actually computed: a terrain site whose
 * horizon file is missing or invalid is computed with a flat horizon and says geometric.
 */
import { MARGIN_DEG, OBSERVER_HEIGHT_M } from '../core/config';
import { bothIntervals, clipIntervalsResult, metrics } from '../core/metrics';
import { skyOf } from '../core/geometry';
import { partitionIntervals } from '../core/intervalPartition';
import { createGeometricHorizon, resolveObserverAltitudeM } from '../core/observer';
import { clearance } from '../core/visibility';
import type { BodyName, EphemerisSample, HorizonProfile, Interval, IntervalsResult, LanderClass, MetricsResult, Scenario, Site, Sky, Tier, VisibilityContext } from '../core/types';
import { parseHorizonProfile } from './horizon';

export interface ScenarioResult {
  scenario: Scenario;
  /** Tier actually computed (CLAUDE.md: the badge always matches what was computed). */
  tier: Tier;
  marginDeg: number;
  sun: Interval[];
  earth: Interval[];
  sunResult: IntervalsResult;
  earthResult: IntervalsResult;
  both: Interval[];
  metrics: MetricsResult;
}

export type ComputeFn = (
  scenario: Scenario, horizon: HorizonProfile, marginDeg: number,
  observer: Pick<VisibilityContext, 'site' | 'observerHeightM'>, body: BodyName,
) => Promise<IntervalsResult>;

/** Returns the decoded horizon JSON, or null when the file does not exist. */
export type FetchHorizonJson = (siteId: string, landerClass: LanderClass) => Promise<unknown | null>;

export function tierOf(horizon: Pick<HorizonProfile, 'resolutionM'>): Tier {
  if (horizon.resolutionM === null) return 'geometric';
  if (horizon.resolutionM <= 20) return 'terrain_20m';
  return horizon.resolutionM <= 60 ? 'terrain_60m' : 'terrain_80m'; // SLDEM2015 patches are 59.2 m (T5.11)
}

export type BodyState =
  | { status: 'ready'; result: IntervalsResult }
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'unavailable'; message: string };
export type HorizonState =
  | { status: 'loading' }
  | { status: 'unavailable'; message: string }
  | { status: 'ready'; profile: HorizonProfile; reason: string | null };
interface Job { startMs: number; endMs: number; state: BodyState; }

export interface ScienceStore {
  subscribe(cb: () => void): () => void;
  version(): number;
  setSites(sites: readonly Site[]): void;
  setProfile(siteId: string, profile: HorizonProfile | null, reason?: string): void;
  horizon(siteId: string, landerClass: LanderClass): HorizonProfile | null;
  horizonState(siteId: string, landerClass: LanderClass): HorizonState;
  bodyState(s: Scenario, body: BodyName): BodyState;
  scenario(s: Scenario, bodies?: readonly BodyName[]): ScenarioResult | null;
  /** Explicit retry also reloads a failed/missing horizon and ephemeris request. */
  retry(s: Scenario): void;
  error(): string | null;
}

/** Current request failures, rather than a global error belonging to a different site/window. */
export function requestFailure(science: Partial<Pick<ScienceStore, 'bodyState'>>, scenario: Scenario,
  bodies: readonly BodyName[] = ['sun', 'earth']): string | null {
  const errors = bodies.flatMap((body) => {
    const state = science.bodyState?.(scenario, body);
    return state?.status === 'error' ? [`${body === 'sun' ? 'Sun' : 'Earth'}: ${state.message}`] : [];
  });
  return errors.length ? errors.join('; ') : null;
}

export function createScienceStore(deps: { compute: ComputeFn; fetchHorizonJson: FetchHorizonJson }): ScienceStore {
  const listeners = new Set<() => void>();
  let version = 0;
  let lastError: string | null = null;
  const sites = new Map<string, Site>();
  const overrides = new Map<string, { profile: HorizonProfile | null; reason?: string }>();
  const horizons = new Map<string, HorizonState>();
  const jobs = new Map<string, Job[]>();
  const results = new Map<string, ScenarioResult>();
  const bump = () => { version++; results.clear(); for (const cb of listeners) cb(); };
  function invalidate(siteId: string, cls?: LanderClass) {
    const prefix = `${siteId}|${cls ? `${cls}` : ''}`;
    for (const key of horizons.keys()) if (key.startsWith(prefix)) horizons.delete(key);
    for (const key of jobs.keys()) if (key.startsWith(prefix)) jobs.delete(key);
    results.clear();
  }
  function loadHorizon(site: Site, cls: LanderClass): HorizonState {
    const key = `${site.id}|${cls}`;
    const hit = horizons.get(key);
    if (hit) return hit;
    const flat = (reason: string): Extract<HorizonState, { status: 'ready' }> => ({ status: 'ready',
      profile: createGeometricHorizon(site, cls, OBSERVER_HEIGHT_M[cls]),
      reason: `${reason} Geometric flat horizon; ground elevation assumed 0 m above the reference sphere; observer height ${OBSERVER_HEIGHT_M[cls]} m.`,
    });
    const override = overrides.get(site.id);
    if (override || site.tier === 'geometric') {
      let state: HorizonState;
      if (override?.profile) {
        try {
          if (override.profile.landerClass !== cls) throw new Error('profile class does not match selection');
          resolveObserverAltitudeM(site, override.profile, OBSERVER_HEIGHT_M[cls]);
          state = override.profile.resolutionM === null
            ? { ...flat(override.reason ?? 'Intentional geometric calculation.'), profile: override.profile }
            : { status: 'ready', profile: override.profile, reason: override.reason ?? null };
        } catch (err) { state = flat(`Terrain unavailable: ${String(err)}.`); }
      } else state = flat(override?.reason ?? 'Intentional geometric calculation.');
      horizons.set(key, state);
      return state;
    }
    const pending: HorizonState = { status: 'loading' };
    horizons.set(key, pending);
    Promise.resolve().then(() => deps.fetchHorizonJson(site.id, cls)).then((json): HorizonState => {
      if (json === null) return flat('Terrain unavailable: horizon file missing.');
      const parsed = parseHorizonProfile(json, { site, landerClass: cls, observerHeightM: OBSERVER_HEIGHT_M[cls] });
      return parsed.ok ? { status: 'ready', profile: parsed.profile, reason: null }
        : flat(`Terrain unavailable: ${parsed.detail}.`);
    }).catch((err: unknown) => flat(`Terrain request failed: ${err instanceof Error ? err.message : String(err)}.`))
      .then((state) => {
        // An invalidated request cannot overwrite newer coordinates/profile/retry inputs.
        if (horizons.get(key) !== pending) return;
        horizons.set(key, state); bump();
      });
    return pending;
  }
  function body(s: Scenario, b: BodyName): BodyState {
    const site = sites.get(s.siteId);
    if (!site) return { status: 'unavailable', message: 'No scientific provider for this site.' };
    if (!Number.isFinite(s.startMs) || !Number.isFinite(s.durationMs) || s.durationMs <= 0)
      return { status: 'error', message: 'Invalid scenario window.' };
    const h = loadHorizon(site, s.landerClass);
    if (h.status !== 'ready') return h.status === 'loading' ? h : { status: 'unavailable', message: h.message };
    const key = `${site.id}|${s.landerClass}|${b}`;
    const list = jobs.get(key) ?? [];
    jobs.set(key, list);
    const endMs = s.startMs + s.durationMs;
    const cover = list.find((j) => j.startMs <= s.startMs && j.endMs >= endMs);
    if (cover) return cover.state.status === 'ready'
      ? { status: 'ready', result: clipIntervalsResult(cover.state.result, s.startMs, endMs) } : cover.state;
    const job: Job = { startMs: s.startMs, endMs, state: { status: 'loading' } };
    list.push(job);
    Promise.resolve().then(() => deps.compute(s, h.profile, MARGIN_DEG[tierOf(h.profile)], {
      site: { id: site.id, latDeg: h.profile.latDeg, lonDegEast: h.profile.lonDegEast },
      observerHeightM: h.profile.observerHeightM,
    }, b)).then((result) => {
      if (jobs.get(key) !== list) return;
      partitionIntervals(result, { startMs: s.startMs, endMs });
      job.state = { status: 'ready', result }; bump();
    }).catch((err: unknown) => {
      if (jobs.get(key) !== list) return;
      lastError = err instanceof Error ? err.message : String(err);
      job.state = { status: 'error', message: lastError }; bump();
    });
    return job.state;
  }
  return {
    subscribe(cb) { listeners.add(cb); return () => listeners.delete(cb); },
    version: () => version,
    error: () => lastError,
    setSites(list) {
      let changed = false;
      for (const s of list) {
        const old = sites.get(s.id);
        if (!old) changed = true;
        if (old && (old.latDeg !== s.latDeg || old.lonDegEast !== s.lonDegEast || old.tier !== s.tier)) {
          invalidate(s.id); overrides.delete(s.id); changed = true;
        }
        sites.set(s.id, s);
      }
      if (changed) bump();
    },
    setProfile(siteId, profile, reason) {
      overrides.set(siteId, { profile, reason }); invalidate(siteId); bump();
    },
    horizonState(siteId, cls) {
      const site = sites.get(siteId);
      return site ? loadHorizon(site, cls) : { status: 'unavailable', message: 'No site selected.' };
    },
    horizon(siteId, cls) {
      const site = sites.get(siteId);
      const state = site && loadHorizon(site, cls);
      return state?.status === 'ready' ? state.profile : null;
    },
    bodyState: body,
    retry(s) { invalidate(s.siteId, s.landerClass); lastError = null; bump(); },
    scenario(s, bodies = ['sun', 'earth']) {
      const site = sites.get(s.siteId);
      if (!site || !(s.durationMs > 0)) return null;
      const key = `${s.siteId}|${s.landerClass}|${s.startMs}|${s.durationMs}|${bodies.join()}`;
      const hit = results.get(key);
      if (hit) return hit;
      const h = loadHorizon(site, s.landerClass);
      if (h.status !== 'ready') return null;
      // An explicitly unrequested body remains unavailable, never invented clear/blocked.
      const uncomputed: BodyState = { status: 'ready', result: { intervals: [],
        gaps: [{ startMs: s.startMs, endMs: s.startMs + s.durationMs, reason: 'ephemeris_gap' }] } };
      const [sun, earth] = (['sun', 'earth'] as const).map((b) => bodies.includes(b) ? body(s, b) : uncomputed);
      if (sun.status !== 'ready' || earth.status !== 'ready') return null;
      const sunResult = sun.result, earthResult = earth.result;
      const tier = tierOf(h.profile);
      const result: ScenarioResult = {
        scenario: s, tier, marginDeg: MARGIN_DEG[tier],
        sun: sunResult.intervals, earth: earthResult.intervals, sunResult, earthResult,
        both: bothIntervals(sunResult.intervals, earthResult.intervals),
        metrics: metrics(sunResult, earthResult, { startMs: s.startMs, endMs: s.startMs + s.durationMs }),
      };
      results.set(key, result); return result;
    },
  };
}

export interface ClearanceSeries {
  tMs: Float64Array;
  /** Upper-limb clearance in degrees (CONTRACTS section 1). NaN where the horizon is unknown or no ephemeris is loaded. */
  clearanceDeg: Float32Array;
}

/** Clearance samples for charts. Charts draw these; intervals and metrics never count them. */
export function clearanceSeries(
  body: BodyName, horizon: HorizonProfile, startMs: number, endMs: number, stepMs: number,
  sampleAt: (tMs: number) => EphemerisSample | null,
): ClearanceSeries {
  const n = Math.max(2, Math.floor((endMs - startMs) / stepMs) + 1);
  const tMs = new Float64Array(n);
  const clearanceDeg = new Float32Array(n);
  const site = { id: horizon.siteId, latDeg: horizon.latDeg, lonDegEast: horizon.lonDegEast };
  const altitudeM = resolveObserverAltitudeM(site, horizon, horizon.observerHeightM);
  for (let i = 0; i < n; i++) {
    const t = Math.min(startMs + i * stepMs, endMs);
    tMs[i] = t;
    const sample = sampleAt(t);
    const c = sample && clearance(skyOf(body, sample, site, altitudeM), horizon);
    clearanceDeg[i] = c ?? NaN;
  }
  return { tMs, clearanceDeg };
}

/** Topocentric sky position of a body at the observer of `horizon`; null where no ephemeris is loaded. */
export function skyAt(
  body: BodyName, horizon: HorizonProfile, sampleAt: (tMs: number) => EphemerisSample | null,
): (tMs: number) => Sky | null {
  const site = { id: horizon.siteId, latDeg: horizon.latDeg, lonDegEast: horizon.lonDegEast };
  const altitudeM = resolveObserverAltitudeM(site, horizon, horizon.observerHeightM);
  return (tMs) => {
    const sample = sampleAt(tMs);
    return sample && skyOf(body, sample, site, altitudeM);
  };
}

export interface SkyTrackSeries { tMs: Float64Array; azDeg: Float32Array; elDeg: Float32Array; }

/** Azimuth and elevation samples of a body across a window, for the sky path plot. NaN where there is no ephemeris. */
export function skyTrack(
  body: BodyName, horizon: HorizonProfile, startMs: number, endMs: number, stepMs: number,
  sampleAt: (tMs: number) => EphemerisSample | null,
): SkyTrackSeries {
  const n = Math.max(2, Math.floor((endMs - startMs) / stepMs) + 1);
  const out = { tMs: new Float64Array(n), azDeg: new Float32Array(n), elDeg: new Float32Array(n) };
  const at = skyAt(body, horizon, sampleAt);
  for (let i = 0; i < n; i++) {
    const t = Math.min(startMs + i * stepMs, endMs);
    const sky = at(t);
    out.tMs[i] = t;
    out.azDeg[i] = sky ? sky.azDeg : NaN;
    out.elDeg[i] = sky ? sky.elDeg : NaN;
  }
  return out;
}
