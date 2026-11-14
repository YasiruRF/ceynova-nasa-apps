/**
 * Wording and small calculations for the time controls (T3.6, Part07 "Time controls", Part05).
 * Kept apart from the component so it can be unit-tested without a browser.
 */

import type { EventKind, StepResult } from '../../core/clock';
import type { BodyName } from '../../core/types';

const SPEED_NAMES: Record<number, string> = {
  60: '1 minute',
  600: '10 minutes',
  3600: '1 hour',
  21600: '6 hours',
  86400: '1 day',
};

/** Short button label, e.g. "1 h/s". */
export function speedShort(v: number): string {
  const s: Record<number, string> = { 60: '1 min/s', 600: '10 min/s', 3600: '1 h/s', 21600: '6 h/s', 86400: '1 day/s' };
  return s[v] ?? `${v}×`;
}

/** Full on-screen wording, e.g. "1 hour per second". Any speed, preset or not, is shown. */
export function speedLong(v: number): string {
  return `${SPEED_NAMES[v] ?? `${v} simulated seconds`} per second`;
}

/** "2026-12-28 06:30 UTC". UTC is the default and is always labelled (Part05 "Time display"). */
export function formatUtc(tMs: number): string {
  return `${new Date(tMs).toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

/** Fixed-vocabulary names for the four jump-to events (Part05 "Jump-to events"). */
export function eventName(body: BodyName, kind: EventKind): string {
  if (body === 'sun') return kind === 'rise' ? 'sunrise' : 'sunset';
  return kind === 'rise' ? 'Earthrise' : 'Earthset';
}

/** The message after a step. Never claims an event that was not found (Part05). */
export function stepMessage(result: StepResult, body: BodyName, kind: EventKind): string {
  const name = eventName(body, kind);
  switch (result.status) {
    case 'moved':
      return `Moved to the next ${name}: ${formatUtc(result.tMs)}.`;
    case 'none':
      return `No ${name} before the end of the mission window.`;
    case 'unavailable':
      return 'Event search is not connected yet (needs core/events.ts, T2.4).';
  }
}

/** Scrubber position 0..SCRUB_STEPS for a time in the window, and back. */
export const SCRUB_STEPS = 10_000;

export function timeToScrub(tMs: number, startMs: number, endMs: number): number {
  if (!(endMs > startMs)) return 0;
  const f = (tMs - startMs) / (endMs - startMs);
  return Math.round(Math.min(1, Math.max(0, f)) * SCRUB_STEPS);
}

export function scrubToTime(pos: number, startMs: number, endMs: number): number {
  return startMs + (Math.min(SCRUB_STEPS, Math.max(0, pos)) / SCRUB_STEPS) * (endMs - startMs);
}
