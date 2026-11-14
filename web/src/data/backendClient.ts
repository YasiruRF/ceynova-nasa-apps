/**
 * Client for the custom-point horizon backend (CONTRACTS section 5).
 *
 * Never throws: every failure (no URL, network error, timeout, any non-200 reply, a reply that does
 * not match the contract) comes back as `{ ok: false, reason }`, and the caller shows a geometric
 * result labelled as such. The app never breaks when the backend is down (web/CLAUDE.md, data/).
 */

import { BACKEND_AZ_STEP_DEG, BACKEND_MAX_RANGE_KM, BACKEND_TIMEOUT_MS } from '../core/config';
import type { HorizonProfile, LanderClass } from '../core/types';
import { parseHorizonJson } from './horizonJson';
import type { FetchFn } from './sites';

export type BackendFailure = 'no_backend_url' | 'outside_dem' | 'busy' | 'bad_parameters' | 'http_error' | 'timeout' | 'network' | 'bad_reply';

export type BackendResult =
  | { ok: true; profile: HorizonProfile }
  | { ok: false; reason: BackendFailure; detail: string };

export interface BackendOptions {
  baseUrl?: string;
  timeoutMs?: number;
  fetchFn?: FetchFn;
}

/** Plain-language text for each failure, shown next to the geometric label. */
export const BACKEND_FAILURE_TEXT: Record<BackendFailure, string> = {
  no_backend_url: 'Terrain service not configured',
  outside_dem: 'Point is outside the terrain data',
  busy: 'Terrain service busy',
  bad_parameters: 'Terrain service rejected the request',
  http_error: 'Terrain service error',
  timeout: 'Terrain service did not answer in time',
  network: 'Terrain service not reachable',
  bad_reply: 'Terrain service sent data in an unexpected format',
};

export async function fetchCustomHorizon(
  latDeg: number,
  lonDegEast: number,
  heightM: number,
  landerClass: LanderClass,
  opts: BackendOptions = {},
): Promise<BackendResult> {
  const baseUrl = (opts.baseUrl ?? import.meta.env.VITE_BACKEND_URL ?? '').replace(/\/$/, '');
  if (!baseUrl) return { ok: false, reason: 'no_backend_url', detail: 'VITE_BACKEND_URL is empty' };
  const fetchFn = opts.fetchFn ?? fetch;
  const qs = new URLSearchParams({
    lat: String(latDeg),
    lon: String(lonDegEast),
    height_m: String(heightM),
    max_range_km: String(BACKEND_MAX_RANGE_KM),
    az_step_deg: String(BACKEND_AZ_STEP_DEG),
  });
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, opts.timeoutMs ?? BACKEND_TIMEOUT_MS);
  try {
    const res = await fetchFn(`${baseUrl}/horizon?${qs}`, { signal: controller.signal });
    if (res.status !== 200) {
      let code = '';
      try {
        code = String(((await res.json()) as { error?: unknown }).error ?? '');
      } catch {
        // body not JSON: keep the HTTP status only
      }
      const reason: BackendFailure =
        code === 'outside_dem' ? 'outside_dem' : code === 'busy' ? 'busy' : code === 'bad_parameters' ? 'bad_parameters' : 'http_error';
      return { ok: false, reason, detail: `HTTP ${res.status}${code ? ` ${code}` : ''}` };
    }
    let body: unknown;
    try {
      body = await res.json();
    } catch {
      return { ok: false, reason: 'bad_reply', detail: 'reply is not JSON' };
    }
    try {
      const profile = parseHorizonJson(body, { siteId: 'custom', landerClass });
      return { ok: true, profile };
    } catch (err) {
      return { ok: false, reason: 'bad_reply', detail: (err as Error).message };
    }
  } catch (err) {
    if (timedOut) return { ok: false, reason: 'timeout', detail: `no reply after ${opts.timeoutMs ?? BACKEND_TIMEOUT_MS} ms` };
    return { ok: false, reason: 'network', detail: (err as Error).message ?? String(err) };
  } finally {
    clearTimeout(timer);
  }
}
