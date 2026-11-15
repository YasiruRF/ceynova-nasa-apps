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

interface Job { startMs: number; endMs: number; result: IntervalsResult | null; }

export interface ScienceStore {
  subscribe(cb: () => void): () => void;
  /** Changes whenever a horizon or a result arrives. */
  version(): number;
  setSites(sites: readonly Site[]): void;
  /** A custom point's backend profile (or null for geometric). Clears that site's cached results. */
  setProfile(siteId: string, profile: HorizonProfile | null): void;
  /** The horizon the numbers use: terrain, or the flat geometric fallback. Null while loading. */
  horizon(siteId: string, landerClass: LanderClass): HorizonProfile | null;
  /** Cached result, or null while it is being computed (the computation is started). */
  scenario(s: Scenario, bodies?: readonly BodyName[]): ScenarioResult | null;
  /** Message of the last failed computation, or null. */
  error(): string | null;
}

export function createScienceStore(deps: { compute: ComputeFn; fetchHorizonJson: FetchHorizonJson }): ScienceStore {
  const listeners = new Set<() => void>();
  let version = 0;
  let lastError: string | null = null;
  const sites = new Map<string, Site>();
  const overrides = new Map<string, HorizonProfile | null>();
  const horizons = new Map<string, HorizonProfile | 'loading'>();
  const jobs = new Map<string, Job[]>(); // key: site|class|body
  const results = new Map<string, ScenarioResult>();

  const bump = () => {
    version++;
    results.clear();
    for (const cb of listeners) cb();
  };

  function loadHorizon(site: Site, cls: LanderClass): HorizonProfile | null {
    const key = `${site.id}|${cls}`;
    const hit = horizons.get(key);
    if (hit) return hit === 'loading' ? null : hit;
    const flat = () => createGeometricHorizon(site, cls, OBSERVER_HEIGHT_M[cls]);
    if (overrides.has(site.id)) {
      const p = overrides.get(site.id);
      const h = p && p.landerClass === cls ? p : flat();
      horizons.set(key, h);
      return h;
    }
    if (site.tier === 'geometric') {
      const h = flat();
      horizons.set(key, h);
      return h;
    }
    horizons.set(key, 'loading');
    deps.fetchHorizonJson(site.id, cls)
      .then((json) => {
        const height = (json as { observer_height_m?: unknown } | null)?.observer_height_m;
        const parsed = json === null || typeof height !== 'number'
          ? null
          : parseHorizonProfile(json, { site, landerClass: cls, observerHeightM: height });
        return parsed?.ok ? parsed.profile : flat(); // terrain data unavailable: geometric, labelled as such
      })
      .catch(() => flat())
      .then((h) => {
        horizons.set(key, h);
        bump();
      });
    return null;
  }

  /** Intervals and gaps of one body over [startMs, endMs), from the cache; null while computing. */
  function body(site: Site, horizon: HorizonProfile, s: Scenario, b: BodyName): IntervalsResult | null {
    const key = `${site.id}|${s.landerClass}|${b}`;
    const list = jobs.get(key) ?? [];
    jobs.set(key, list);
    const endMs = s.startMs + s.durationMs;
    const cover = list.find((j) => j.startMs <= s.startMs && j.endMs >= endMs);
    if (cover) return cover.result && clipIntervalsResult(cover.result, s.startMs, endMs);
    const job: Job = { startMs: s.startMs, endMs, result: null };
    list.push(job);
    deps.compute(s, horizon, MARGIN_DEG[tierOf(horizon)], {
      site: { id: site.id, latDeg: horizon.latDeg, lonDegEast: horizon.lonDegEast },
      observerHeightM: horizon.observerHeightM,
    }, b).then(
      (r) => {
        job.result = r;
        bump();
      },
      (err: Error) => {
        list.splice(list.indexOf(job), 1); // not cached, so it can be retried
        lastError = err.message;
        bump();
      },
    );
    return null;
  }

  return {
    subscribe(cb) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    version: () => version,
    error: () => lastError,
    setSites(list) {
      for (const s of list) sites.set(s.id, s);
    },
    setProfile(siteId, profile) {
      overrides.set(siteId, profile);
      for (const k of [...horizons.keys(), ...jobs.keys()]) {
        if (k.startsWith(`${siteId}|`)) {
          horizons.delete(k);
          jobs.delete(k);
        }
      }
      bump();
    },
    horizon(siteId, landerClass) {
      const site = sites.get(siteId);
      return site ? loadHorizon(site, landerClass) : null;
    },
    scenario(s, bodies = ['sun', 'earth']) {
      const site = sites.get(s.siteId);
      if (!site || !(s.durationMs > 0)) return null;
      const key = `${s.siteId}|${s.landerClass}|${s.startMs}|${s.durationMs}|${bodies.join()}`;
      const hit = results.get(key);
      if (hit) return hit;
      const horizon = loadHorizon(site, s.landerClass);
      if (!horizon) return null;
      // Start every body before returning, so they compute in parallel.
      const uncomputed: IntervalsResult = {
        intervals: [],
        gaps: [{ startMs: s.startMs, endMs: s.startMs + s.durationMs, reason: 'ephemeris_gap' }],
      };
      const [sunResult, earthResult] = (['sun', 'earth'] as const).map((b) => (bodies.includes(b) ? body(site, horizon, s, b) : uncomputed));
      if (!sunResult || !earthResult) return null;
      const tier = tierOf(horizon);
      const result: ScenarioResult = {
        scenario: s, tier, marginDeg: MARGIN_DEG[tier],
        sun: sunResult.intervals, earth: earthResult.intervals,
        sunResult, earthResult,
        both: bothIntervals(sunResult.intervals, earthResult.intervals),
        metrics: metrics(sunResult, earthResult, { startMs: s.startMs, endMs: s.startMs + s.durationMs }),
      };
      results.set(key, result);
      return result;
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
