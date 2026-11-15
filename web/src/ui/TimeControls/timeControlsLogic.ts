import { SPEED_PRESETS, type ClockStore, type EventKind, type StepResult } from '../../core/clock';
import type { BodyName } from '../../core/types';

/** Pure helpers for the time controls (T3.6). Wording follows Part 7. */

const SPEED_LABEL: Record<number, string> = {
  60: '1 min',
  600: '10 min',
  3600: '1 hour',
  21600: '6 hours',
  86400: '1 day',
};

/** Simulated time that passes in one real second, in words. */
export function speedLabel(simSecPerRealSec: number): string {
  const v = Math.abs(simSecPerRealSec);
  return SPEED_LABEL[v] ?? `${v} s`;
}

/** The line that is always on screen, so a screenshot is unambiguous (Part 7). */
export function stateLine(playing: boolean, simSecPerRealSec: number): string {
  const dir = simSecPerRealSec < 0 ? ' backwards' : '';
  return `${playing ? 'Playing' : 'Paused'}${dir} · ${speedLabel(simSecPerRealSec)} per second`;
}

export const EVENT_LABEL: Record<BodyName, Record<EventKind, string>> = {
  sun: { rise: 'Sunrise', set: 'Sunset' },
  earth: { rise: 'Earthrise', set: 'Earthset' },
};

/** What to tell the user after "step to next event". Never claims an event that was not found. */
export function stepMessage(result: StepResult, body: BodyName, kind: EventKind): string {
  const label = EVENT_LABEL[body][kind];
  const name = body === 'sun' ? label.toLowerCase() : label; // Earth keeps its capital
  if (result.status === 'moved') return `Moved to the next ${name}.`;
  if (result.status === 'none') return `No ${name} before the end of the window.`;
  if (result.status === 'incomplete') return `Next ${name} unavailable (${result.reason.replace('_', ' ')}).`;
  return 'Select a site to step between its events.';
}

/** Scrubber position 0..1 to a clock time. Dragging always goes through scrub(), which pauses. */
export function scrubTo(clock: ClockStore, fraction: number): void {
  const { windowStartMs, windowEndMs } = clock.getState();
  const f = Math.min(1, Math.max(0, fraction));
  clock.scrub(windowStartMs + f * (windowEndMs - windowStartMs));
}

export function windowFraction(tMs: number, startMs: number, endMs: number): number {
  return endMs > startMs ? Math.min(1, Math.max(0, (tMs - startMs) / (endMs - startMs))) : 0;
}

/** The next faster or slower preset; stays put at either end. */
export function neighbourSpeed(current: number, direction: 1 | -1): number {
  const sign = current < 0 ? -1 : 1;
  const i = SPEED_PRESETS.indexOf(Math.abs(current) as (typeof SPEED_PRESETS)[number]);
  if (i < 0) return sign * SPEED_PRESETS[2];
  return sign * SPEED_PRESETS[Math.min(SPEED_PRESETS.length - 1, Math.max(0, i + direction))];
}

/** Within this distance of the real current time the clock counts as "now". */
export const NOW_TOLERANCE_MS = 60_000;

export type TimeRelation = 'past' | 'now' | 'future';

/** Is the simulated time before, at or after the real current time? */
export function timeRelation(tMs: number, realNowMs: number): TimeRelation {
  if (Math.abs(tMs - realNowMs) <= NOW_TOLERANCE_MS) return 'now';
  return tMs < realNowMs ? 'past' : 'future';
}

/** Following the real clock: playing forwards at 1 s per second and within a few seconds of real now. */
export function isLive(playing: boolean, speed: number, tMs: number, realNowMs: number): boolean {
  return playing && speed === 1 && Math.abs(tMs - realNowMs) <= 5_000;
}

/** `datetime-local` value (minute precision) for a time, written in UTC. */
export function toUtcInput(tMs: number): string {
  return new Date(tMs).toISOString().slice(0, 16);
}

/** Time from a `datetime-local` value read as UTC, or null when it is empty or invalid. */
export function fromUtcInput(value: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(value)) return null;
  const ms = Date.parse(`${value}Z`);
  return Number.isFinite(ms) ? ms : null;
}

/** Elapsed mission time, for the scrubber read-out: "T+ 3 d 04 h". */
export function elapsedLabel(tMs: number, startMs: number): string {
  const h = Math.max(0, Math.floor((tMs - startMs) / 3_600_000));
  return `T+ ${Math.floor(h / 24)} d ${String(h % 24).padStart(2, '0')} h`;
}
