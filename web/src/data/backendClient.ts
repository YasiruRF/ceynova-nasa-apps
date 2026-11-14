import type { HorizonProfile, Tier } from '../core/types';
import { parseHorizonProfile } from './horizon';

/**
 * Client for the terrain backend (CONTRACTS section 5, T3.9). Any non-200 reply, timeout, network
 * failure or malformed body is "terrain data unavailable": this function never throws, so a stopped
 * backend cannot break the page. The caller then shows a geometric result with a visible label.
 */

export type BackendFailure = 'not_configured' | 'outside_dem' | 'bad_parameters' | 'busy' | 'timeout' | 'network' | 'invalid';

export type BackendResult =
  | { ok: true; profile: HorizonProfile; tier: Tier }
  | { ok: false; reason: BackendFailure; detail: string };

export interface BackendRequest {
  latDeg: number;
  lonDegEast: number;
  /** Height above local ground, metres, finite and nonnegative. */
  heightM: number;
}

export interface BackendOptions {
  timeoutMs?: number;
  fetchFn?: typeof fetch;
}

export const BACKEND_TIMEOUT_MS = 8000;
const MAX_RANGE_KM = 150;
const AZ_STEP_DEG = 0.5;
/** The backend rounds to 1e-4 degrees (CONTRACTS section 5); a reply further away than this is not our point. */
const COORD_TOLERANCE_DEG = 2e-4;

/** Tier that matches the DEM the backend actually used. Null for a resolution the tiers do not cover. */
export function tierFromResolution(resolutionM: number | null): Tier | null {
  if (resolutionM === 20) return 'terrain_20m';
  if (resolutionM === 80) return 'terrain_80m';
  return null;
}

export const FAILURE_LABEL: Record<BackendFailure, string> = {
  not_configured: 'No terrain service is configured.',
  outside_dem: 'This point is outside the terrain data.',
  bad_parameters: 'The terrain service rejected these coordinates.',
  busy: 'The terrain service is busy.',
  timeout: 'The terrain service did not answer in time.',
  network: 'The terrain service could not be reached.',
  invalid: 'The terrain service sent a reply that could not be used.',
};

function fail(reason: BackendFailure, detail = FAILURE_LABEL[reason]): BackendResult {
  return { ok: false, reason, detail };
}

export async function fetchCustomHorizon(
  backendUrl: string | undefined,
  req: BackendRequest,
  opts: BackendOptions = {},
): Promise<BackendResult> {
  if (!backendUrl) return fail('not_configured');
  if (!Number.isFinite(req.latDeg) || !Number.isFinite(req.lonDegEast) || !(req.heightM >= 0) || !Number.isFinite(req.heightM)) {
    return fail('bad_parameters');
  }
  const base = backendUrl.replace(/\/+$/, '');
  const query = new URLSearchParams({
    lat: String(req.latDeg),
    lon: String(req.lonDegEast),
    height_m: String(req.heightM),
    max_range_km: String(MAX_RANGE_KM),
    az_step_deg: String(AZ_STEP_DEG),
  });
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), opts.timeoutMs ?? BACKEND_TIMEOUT_MS);
  try {
    const res = await (opts.fetchFn ?? fetch)(`${base}/horizon?${query}`, { signal: ctl.signal });
    if (!res.ok) {
      let code = '';
      try {
        code = String(((await res.json()) as { error?: unknown }).error ?? '');
      } catch {
        /* a non-JSON error body still means unavailable */
      }
      if (code === 'outside_dem' || code === 'bad_parameters' || code === 'busy') return fail(code);
      return fail('network', `The terrain service answered with HTTP ${res.status}.`);
    }
    const doc = (await res.json()) as Record<string, unknown>;
    // The profile validator checks the reply against the point it was asked for.
    const parsed = parseHorizonProfile(doc, {
      // The backend rounds coordinates (section 5), so the reply's own point is the one geometry must use.
      site: { id: String(doc.site_id), latDeg: Number(doc.lat_deg), lonDegEast: Number(doc.lon_deg_east) },
      landerClass: doc.lander_class as 'small' | 'medium' | 'large',
      observerHeightM: req.heightM,
    });
    if (!parsed.ok) return fail('invalid', parsed.detail);
    const p = parsed.profile;
    if (Math.abs(p.latDeg - req.latDeg) > COORD_TOLERANCE_DEG || Math.abs(p.lonDegEast - req.lonDegEast) > COORD_TOLERANCE_DEG) {
      return fail('invalid', 'The reply is for a different point than the one requested.');
    }
    const tier = tierFromResolution(p.resolutionM);
    if (!tier) return fail('invalid', `The reply used an unrecognised DEM resolution (${p.resolutionM} m).`);
    return { ok: true, profile: p, tier };
  } catch (e) {
    if (ctl.signal.aborted) return fail('timeout');
    return fail('network', e instanceof Error ? e.message : undefined);
  } finally {
    clearTimeout(timer);
  }
}
