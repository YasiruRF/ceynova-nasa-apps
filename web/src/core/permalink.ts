/**
 * Permalinks (T5.6, CONTRACTS section 9):
 *   ?a=<siteId>,<startUtc>,<durationDays>,<landerClass>&b=<same>&mode=planner|game&t=<tMs>
 * Custom points use siteId = custom:<lat>:<lon>. `b` is optional. Unknown parameters are
 * ignored, and anything malformed is dropped rather than guessed.
 */
import type { LanderClass, Scenario } from './types';

const DAY_MS = 86_400_000;
const CLASSES: readonly LanderClass[] = ['small', 'medium', 'large'];

export type Mode = 'planner' | 'game';
export interface Permalink { a?: Scenario; b?: Scenario; mode?: Mode; tMs?: number; /** Mission planner state (core/planner.ts encodePlan); opaque here. */ plan?: string; /** Open workspace panel id and Simple/Science level; both optional. */ panel?: string; detail?: 'simple' | 'science'; }

function encodeScenario(s: Scenario): string {
  const start = new Date(s.startMs).toISOString().replace('.000Z', 'Z');
  return [s.siteId, start, +(s.durationMs / DAY_MS).toFixed(4), s.landerClass].join(',');
}

function decodeScenario(v: string | null): Scenario | undefined {
  if (!v) return undefined;
  const [siteId, start, days, cls] = v.split(',');
  const startMs = Date.parse(start ?? '');
  const durationMs = Number(days) * DAY_MS;
  if (!siteId || !Number.isFinite(startMs) || !(durationMs > 0) || durationMs > 366 * DAY_MS || !CLASSES.includes(cls as LanderClass)) {
    return undefined;
  }
  return { siteId, startMs, durationMs, landerClass: cls as LanderClass };
}

/** Query string without the leading "?". */
export function encodePermalink(p: Permalink): string {
  const q = new URLSearchParams();
  if (p.a) q.set('a', encodeScenario(p.a));
  if (p.b) q.set('b', encodeScenario(p.b));
  if (p.mode) q.set('mode', p.mode);
  if (p.plan) q.set('plan', p.plan);
  if (p.panel) q.set('panel', p.panel);
  if (p.detail) q.set('detail', p.detail);
  if (p.tMs !== undefined && Number.isFinite(p.tMs)) q.set('t', String(Math.round(p.tMs)));
  return q.toString();
}

export function decodePermalink(search: string): Permalink {
  const q = new URLSearchParams(search);
  const mode = q.get('mode');
  const t = q.get('t');
  const tMs = t === null || t === '' ? NaN : Number(t);
  return {
    a: decodeScenario(q.get('a')),
    b: decodeScenario(q.get('b')),
    mode: mode === 'planner' || mode === 'game' ? mode : undefined,
    tMs: Number.isFinite(tMs) ? tMs : undefined,
    plan: q.get('plan') || undefined,
    panel: /^[a-z]{2,16}$/.test(q.get('panel') ?? '') ? q.get('panel')! : undefined,
    detail: q.get('detail') === 'science' || q.get('detail') === 'simple' ? (q.get('detail') as 'simple' | 'science') : undefined,
  };
}

/** `custom:<lat>:<lon>` to coordinates, or null when the id is not a valid custom point. */
export function parseCustomId(siteId: string): { latDeg: number; lonDegEast: number } | null {
  const m = /^custom:(-?\d+(?:\.\d+)?):(-?\d+(?:\.\d+)?)$/.exec(siteId);
  if (!m) return null;
  const latDeg = Number(m[1]);
  const lonDegEast = Number(m[2]);
  return Math.abs(latDeg) <= 90 && Math.abs(lonDegEast) <= 180 ? { latDeg, lonDegEast } : null;
}
