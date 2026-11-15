/** Pure visibility/root extraction. Coverage and detection limits: docs/T2.3_Visibility_Intervals.md. */
import { INTERVAL_LIMITS } from './config';
import { skyOf } from './geometry';
import { resolveObserverAltitudeM } from './observer';
import type {
  BodyName, CoverageRange, DataGap, HorizonProfile, IntervalsResult, Scenario, Sky, VisibilityContext, VisState,
} from './types';

/** Invalid caller data is distinct from a sampler/programming error. */
export class VisibilityInputError extends RangeError {}

function requireInput(ok: boolean, message: string): asserts ok {
  if (!ok) throw new VisibilityInputError(message);
}
function finite(value: number, label: string): void {
  requireInput(typeof value === 'number' && Number.isFinite(value), `${label} must be finite`);
}
function validateMargin(margin: number): void {
  finite(margin, 'margin');
  requireInput(margin >= 0, 'margin must be nonnegative');
}
function validateWindow(start: number, end: number): void {
  requireInput(typeof start === 'number' && typeof end === 'number' && Number.isFinite(start) && Number.isFinite(end) && end > start
    && Number.isFinite(new Date(start).getTime()) && Number.isFinite(new Date(end).getTime()), 'invalid time window');
}
function validateHorizon(h: Pick<HorizonProfile, 'azStepDeg' | 'n' | 'elevationDeg' | 'valid'>): void {
  requireInput(h !== null && typeof h === 'object' && h.elevationDeg instanceof Float32Array
    && h.valid instanceof Uint8Array, 'horizon requires typed sample arrays');
  requireInput(Number.isInteger(h.n) && h.n >= 2 && Number.isFinite(h.azStepDeg) && h.azStepDeg > 0
    && Math.abs(h.n * h.azStepDeg - 360) < 1e-9, 'horizon must cover one full circle');
  requireInput(h.elevationDeg.length === h.n && h.valid.length === h.n, 'horizon array length mismatch');
  for (let i = 0; i < h.n; i++) {
    requireInput(Number.isFinite(h.elevationDeg[i]) && (h.valid[i] === 0 || h.valid[i] === 1), 'invalid horizon sample');
  }
}
function validateSky(sky: Sky): void {
  requireInput([sky.azDeg, sky.elDeg, sky.angRadDeg, sky.distKm].every(Number.isFinite)
    && sky.angRadDeg > 0 && sky.distKm > 0, 'invalid sky sample');
}

/** Wrapped linear skyline; an exact knot needs only that sample, never its zero-weight neighbour. */
function horizonAt(h: Pick<HorizonProfile, 'azStepDeg' | 'n' | 'elevationDeg' | 'valid'>, azDeg: number): number | null {
  const wrapped = azDeg % 360;
  const az = wrapped < 0 ? wrapped + 360 : wrapped;
  const position = az / h.azStepDeg;
  // A mathematically exact knot can acquire a few ULPs through division/wrapping.
  const knot = Math.round(position);
  if (Math.abs(position - knot) <= 8 * Number.EPSILON * Math.max(1, Math.abs(position))) {
    const i = knot % h.n;
    return h.valid[i] ? h.elevationDeg[i] : null;
  }
  const i = Math.floor(position) % h.n;
  const u = position - Math.floor(position);
  if (!h.valid[i]) return null;
  if (u === 0) return h.elevationDeg[i];
  const j = (i + 1) % h.n;
  if (!h.valid[j]) return null;
  return h.elevationDeg[i] * (1 - u) + h.elevationDeg[j] * u;
}

export function clearance(sky: Sky, horizon: Pick<HorizonProfile, 'azStepDeg' | 'n' | 'elevationDeg' | 'valid'>, azDeg = sky.azDeg): number | null {
  validateHorizon(horizon);
  validateSky(sky);
  finite(azDeg, 'azimuth');
  const h = horizonAt(horizon, azDeg);
  if (h === null) return null;
  const value = sky.elDeg + sky.angRadDeg - h;
  finite(value, 'clearance');
  return value;
}

export function visState(value: number | null, margin: number): VisState | null {
  validateMargin(margin);
  if (value === null) return null;
  finite(value, 'clearance');
  return value > margin ? 'clear' : value < -margin ? 'blocked' : 'marginal';
}

export function diskFraction(elDeg: number, hDeg: number, angRadDeg: number): number {
  finite(elDeg, 'elevation'); finite(hDeg, 'horizon elevation'); finite(angRadDeg, 'angular radius');
  requireInput(angRadDeg > 0, 'angular radius must be positive');
  const d = (elDeg - hDeg) / angRadDeg;
  if (d >= 1) return 1;
  if (d <= -1) return 0;
  return (Math.acos(-d) + d * Math.sqrt(1 - d * d)) / Math.PI;
}

/** Validate once before the worker loads files, and again at the public numerical boundary. */
export function validateVisibilityInputs(
  body: BodyName, scenario: Scenario, horizon: HorizonProfile, margin: number,
  observer: Pick<VisibilityContext, 'site' | 'observerHeightM'>,
): void {
  requireInput(body === 'sun' || body === 'earth', 'unknown body');
  requireInput(typeof scenario.durationMs === 'number' && Number.isFinite(scenario.durationMs) && scenario.durationMs > 0, 'invalid duration');
  validateWindow(scenario.startMs, scenario.startMs + scenario.durationMs);
  validateMargin(margin);
  validateHorizon(horizon);
  const { site, observerHeightM } = observer;
  requireInput(typeof scenario.siteId === 'string' && scenario.siteId.length > 0 && scenario.siteId === site.id
    && ['small', 'medium', 'large'].includes(scenario.landerClass) && scenario.landerClass === horizon.landerClass,
  'scenario site/class must match the observer and horizon');
  requireInput(Number.isFinite(site.latDeg) && Math.abs(site.latDeg) <= 90
    && Number.isFinite(site.lonDegEast) && Math.abs(site.lonDegEast) <= 180, 'invalid site coordinates');
  requireInput(site.id === horizon.siteId && site.latDeg === horizon.latDeg && site.lonDegEast === horizon.lonDegEast
    && typeof observerHeightM === 'number' && Number.isFinite(observerHeightM) && observerHeightM >= 0
    && observerHeightM === horizon.observerHeightM, 'mismatched horizon site, coordinates or observer height');
  requireInput(Number.isFinite(horizon.groundElevationM) && Number.isFinite(horizon.observerHeightM)
    && (horizon.resolutionM === null ? horizon.groundElevationM === 0 : Number.isFinite(horizon.resolutionM) && horizon.resolutionM > 0), 'invalid observer metadata');
}

export function intervals(
  body: BodyName, scenario: Scenario, horizon: HorizonProfile, marginDeg: number, context: VisibilityContext,
): IntervalsResult {
  validateVisibilityInputs(body, scenario, horizon, marginDeg, context);
  requireInput(typeof context.sampleAt === 'function' && Array.isArray(context.coverageRanges), 'sampler and explicit coverage are required');
  // Resolve exactly once; neither an independent override nor missing-ground fallback is allowed.
  let altitudeM: number;
  try { altitudeM = resolveObserverAltitudeM(context.site, horizon, context.observerHeightM); }
  catch (err) {
    if (err instanceof RangeError) throw new VisibilityInputError(err.message);
    throw err;
  }
  const skyAt = (tMs: number): Sky | null => {
    const sample = context.sampleAt(tMs);
    return sample === null ? null : skyOf(body, sample, context.site, altitudeM);
  };
  return intervalsFromSky(scenario.startMs, scenario.startMs + scenario.durationMs,
    skyAt, horizon, marginDeg, context.coverageRanges);
}

/** Sorted union of half-open ranges, clipped to the request. Empty input means no coverage. */
export function normalizeCoverage(ranges: CoverageRange[], startMs: number, endMs: number): CoverageRange[] {
  const sorted: CoverageRange[] = [];
  for (const r of ranges) {
    validateWindow(r.startMs, r.endMs);
    const start = Math.max(startMs, r.startMs), end = Math.min(endMs, r.endMs);
    if (start < end) sorted.push({ startMs: start, endMs: end });
  }
  sorted.sort((a, b) => a.startMs - b.startMs);
  const out: CoverageRange[] = [];
  for (const r of sorted) {
    const last = out[out.length - 1];
    if (last && r.startMs <= last.endMs) last.endMs = Math.max(last.endMs, r.endMs);
    else out.push({ ...r });
  }
  return out;
}

type GapReason = DataGap['reason'];
type Piece = CoverageRange & ({ state: VisState; reason?: never } | { reason: GapReason; state?: never });
interface Point { t: number; sky: Sky | null; c: number | null; reason: GapReason | null; }
/** A newly discovered gap or intervening state forces subdivision, never a fabricated root. */
class SubdivideAt { constructor(readonly point: Point) {} }
const azDelta = (a: number, b: number) => ((b - a + 540) % 360 + 360) % 360 - 180;

/**
 * Coverage is half-open. If omitted, callback availability is assumed within the window.
 * Known gaps MUST be explicit. Finite probes cannot guarantee detecting arbitrary hidden features.
 * Results partition the window; roots have <=100 ms brackets by default (configurable, <=1 s).
 */
export function intervalsFromSky(
  startMs: number, endMs: number, skyAt: (tMs: number) => Sky | null,
  horizon: HorizonProfile, marginDeg: number, coverageRanges?: CoverageRange[],
): IntervalsResult {
  validateWindow(startMs, endMs); validateMargin(marginDeg); validateHorizon(horizon);
  const { bracketMs, probeMs, toleranceMs, endpointInsetMs } = INTERVAL_LIMITS;
  requireInput(bracketMs > 0 && bracketMs <= 600_000 && probeMs > 0 && probeMs <= bracketMs
    && toleranceMs > 0 && toleranceMs <= 1000 && toleranceMs < probeMs
    && endpointInsetMs > 0 && endpointInsetMs <= toleranceMs, 'invalid interval numerical limits');
  const coverage = normalizeCoverage(coverageRanges ?? [{ startMs, endMs }], startMs, endMs);
  const pieces: Piece[] = [];
  function emit(start: number, end: number, status: VisState | GapReason): void {
    if (end <= start) return;
    const isGap = status === 'terrain_gap' || status === 'ephemeris_gap';
    const last = pieces[pieces.length - 1];
    if (last && last.endMs === start && (isGap ? last.reason === status : last.state === status)) last.endMs = end;
    else pieces.push(isGap ? { startMs: start, endMs: end, reason: status } : { startMs: start, endMs: end, state: status });
  }
  function evaluate(t: number): Point {
    const sky = skyAt(t);
    if (sky === null) return { t, sky, c: null, reason: 'ephemeris_gap' };
    validateSky(sky); // Malformed input and callback exceptions must not become data gaps.
    const h = horizonAt(horizon, sky.azDeg);
    const c = h === null ? null : sky.elDeg + sky.angRadDeg - h;
    if (c !== null) finite(c, 'clearance');
    return { t, sky, c, reason: h === null ? 'terrain_gap' : null };
  }
  function root(a: Point, b: Point, threshold: number): number {
    if (a.c === threshold) return a.t;
    if (b.c === threshold) return b.t;
    let lo = a, hi = b;
    while (hi.t - lo.t > toleranceMs) {
      const m = evaluate((lo.t + hi.t) / 2);
      if (m.c === null) throw new SubdivideAt(m);
      if (m.c === threshold) return m.t;
      if ((lo.c! < threshold) === (m.c < threshold)) lo = m;
      else hi = m;
    }
    return (lo.t + hi.t) / 2;
  }
  function connect(a: Point, b: Point): void {
    try {
      const cuts = [a.t, b.t];
      for (const threshold of new Set([-marginDeg, marginDeg])) {
        if ((a.c! <= threshold && b.c! >= threshold) || (a.c! >= threshold && b.c! <= threshold)) {
          if (a.c !== b.c) cuts.push(root(a, b, threshold));
        }
      }
      cuts.sort((x, y) => x - y);
      // Prepare before emitting: a newly discovered null invalidates this entire root bracket.
      const parts: Array<{ start: number; end: number; state: VisState }> = [];
      for (let i = 1; i < cuts.length; i++) {
        if (cuts[i] === cuts[i - 1]) continue;
        const middle = evaluate((cuts[i - 1] + cuts[i]) / 2);
        if (middle.c === null) throw new SubdivideAt(middle);
        if (visState(a.c, marginDeg) === visState(b.c, marginDeg)
          && visState(middle.c, marginDeg) !== visState(a.c, marginDeg)) throw new SubdivideAt(middle);
        parts.push({ start: cuts[i - 1], end: cuts[i], state: visState(middle.c, marginDeg)! });
      }
      for (const p of parts) emit(p.start, p.end, p.state);
    } catch (err) {
      if (!(err instanceof SubdivideAt)) throw err;
      scan(a, err.point); scan(err.point, b);
    }
  }
  function scan(a: Point, b: Point): void {
    const m = evaluate((a.t + b.t) / 2);
    const width = b.t - a.t;
    const points = [a, m, b];
    const mixed = points.some((p) => p.reason !== a.reason);
    const azFast = a.sky !== null && m.sky !== null && b.sky !== null
      && Math.max(Math.abs(azDelta(a.sky.azDeg, m.sky.azDeg)), Math.abs(azDelta(m.sky.azDeg, b.sky.azDeg))) > horizon.azStepDeg / 2;
    let grazing = false;
    if (a.c !== null && m.c !== null && b.c !== null) {
      const curvature = Math.abs(a.c - 2 * m.c + b.c);
      grazing = [-marginDeg, marginDeg].some((threshold) =>
        Math.min(...points.map((p) => Math.abs(p.c! - threshold))) < 2 * curvature);
    }
    if (width > toleranceMs && (width > probeMs || mixed || azFast || grazing)) {
      scan(a, m); scan(m, b); return;
    }
    if (points.some((p) => p.reason !== null)) {
      // Conservatively keep unresolved boundary cells unknown; never invent a transition through one.
      emit(a.t, b.t, points.some((p) => p.reason === 'ephemeris_gap') ? 'ephemeris_gap' : 'terrain_gap');
    } else {
      connect(a, m); connect(m, b);
    }
  }
  let cursor = startMs;
  for (const range of coverage) {
    emit(cursor, range.startMs, 'ephemeris_gap');
    const lastMs = range.endMs - Math.min(endpointInsetMs, (range.endMs - range.startMs) / 2);
    let left = evaluate(range.startMs);
    while (left.t < lastMs) {
      const right = evaluate(Math.min(lastMs, left.t + bracketMs));
      scan(left, right); left = right;
    }
    emit(lastMs, range.endMs, left.reason ?? visState(left.c, marginDeg)!);
    cursor = range.endMs;
  }
  emit(cursor, endMs, 'ephemeris_gap');
  const result: IntervalsResult = { intervals: [], gaps: [] };
  pieces.forEach((p, i) => {
    if (p.reason) result.gaps.push({ startMs: p.startMs, endMs: p.endMs, reason: p.reason });
    else {
      const startBoundary = p.startMs === startMs ? 'window' : pieces[i - 1]?.reason ? 'data_gap' : 'transition';
      const endBoundary = p.endMs === endMs ? 'window' : pieces[i + 1]?.reason ? 'data_gap' : 'transition';
      result.intervals.push({ startMs: p.startMs, endMs: p.endMs, state: p.state,
        startsBeforeWindow: startBoundary === 'window', endsAfterWindow: endBoundary === 'window', startBoundary, endBoundary });
    }
  });
  return result;
}
