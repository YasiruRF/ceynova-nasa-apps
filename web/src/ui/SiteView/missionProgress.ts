/**
 * Mission-window progress for the site sky view. Reads only what the scenario already computed:
 * the window start and end and the Sun / Earth / both visibility intervals (core/visibility.ts).
 * There are no descent or surface-operation phases here: no durations exist for them in the data.
 */
import type { Interval, VisState } from '../../core/types';
import type { TimelineData } from '../Timeline/timelineLayout';

export type RowState = VisState | 'nodata';

export interface MissionProgress {
  /** 0 before the window, 1 after it, linear in between. */
  fraction: number;
  elapsedMs: number;
  remainingMs: number;
  /** 1-based day of the window the clock is in, capped to the window length. */
  day: number;
  totalDays: number;
  sun: RowState;
  earth: RowState;
  both: RowState;
  /** Time so far inside the window with "Both Sun and Earth visible" clear. */
  bothClearSoFarMs: number;
}

const DAY_MS = 86_400_000;

export function stateAt(intervals: readonly Interval[], tMs: number): RowState {
  for (const iv of intervals) {
    if (tMs >= iv.startMs && tMs < iv.endMs) return iv.state;
  }
  return 'nodata';
}

export function missionProgress(data: Pick<TimelineData, 'startMs' | 'endMs' | 'rows'>, tMs: number): MissionProgress {
  const span = Math.max(1, data.endMs - data.startMs);
  const clamped = Math.min(Math.max(tMs, data.startMs), data.endMs);
  let bothClear = 0;
  for (const iv of data.rows.both) {
    if (iv.state !== 'clear') continue;
    const lo = Math.max(iv.startMs, data.startMs);
    const hi = Math.min(iv.endMs, clamped);
    if (hi > lo) bothClear += hi - lo;
  }
  const totalDays = Math.max(1, Math.round(span / DAY_MS));
  return {
    fraction: (clamped - data.startMs) / span,
    elapsedMs: clamped - data.startMs,
    remainingMs: data.endMs - clamped,
    day: Math.min(totalDays, Math.floor((clamped - data.startMs) / DAY_MS) + 1),
    totalDays,
    sun: stateAt(data.rows.sun, tMs),
    earth: stateAt(data.rows.earth, tMs),
    both: stateAt(data.rows.both, tMs),
    bothClearSoFarMs: bothClear,
  };
}

export const STATE_TEXT: Record<RowState, string> = {
  clear: 'Clear',
  marginal: 'Marginal',
  blocked: 'Blocked',
  nodata: 'No data',
};

export function formatDuration(ms: number): string {
  const h = Math.max(0, Math.round(ms / 3_600_000));
  return `${Math.floor(h / 24)} d ${h % 24} h`;
}
