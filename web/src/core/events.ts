/**
 * Rise and set events as ranges (T2.4, Part 5). A rise is a marginal interval with
 * blocked directly before it and clear directly after it; a set is the reverse. The
 * range is that marginal interval. Neighbours must touch: a data gap never completes
 * an event, and when no transition is found the answer is null, never an invented time.
 */
import type { NextEventFinder } from './clock';
import type { BodyName, EventRange, Interval } from './types';

function eventAt(intervals: Interval[], i: number): EventRange | null {
  const iv = intervals[i];
  const before = intervals[i - 1];
  const after = intervals[i + 1];
  if (!before || !after || iv.state !== 'marginal') return null;
  if (before.endMs !== iv.startMs || after.startMs !== iv.endMs) return null;
  if (before.state === 'blocked' && after.state === 'clear') return { kind: 'rise', earliestMs: iv.startMs, latestMs: iv.endMs };
  if (before.state === 'clear' && after.state === 'blocked') return { kind: 'set', earliestMs: iv.startMs, latestMs: iv.endMs };
  return null;
}

/** Every rise and set in a list of intervals, in time order. */
export function allEvents(intervals: Interval[]): EventRange[] {
  const out: EventRange[] = [];
  for (let i = 1; i < intervals.length - 1; i++) {
    const ev = eventAt(intervals, i);
    if (ev) out.push(ev);
  }
  return out;
}

/** The next rise and the next set that end after `fromMs` and start within the search limit. */
export function nextEvents(
  intervals: Interval[],
  fromMs: number,
  searchLimitMs: number,
): { rise: EventRange | null; set: EventRange | null } {
  let rise: EventRange | null = null;
  let set: EventRange | null = null;
  const limit = fromMs + searchLimitMs;
  for (const ev of allEvents(intervals)) {
    if (ev.latestMs <= fromMs) continue;
    if (ev.earliestMs > limit) break;
    if (ev.kind === 'rise') rise ??= ev;
    else set ??= ev;
    if (rise && set) break;
  }
  return { rise, set };
}

/**
 * Event finder for the clock's "step to next event" (CONTRACTS section 7). Steps to the
 * start of the event's range, strictly after `fromMs`, so a step always moves forward.
 */
export function eventFinder(lists: Record<BodyName, Interval[]>): NextEventFinder {
  const events = { sun: allEvents(lists.sun), earth: allEvents(lists.earth) };
  return (body, kind, fromMs, limitMs) =>
    events[body].find((e) => e.kind === kind && e.earliestMs > fromMs && e.earliestMs <= limitMs)?.earliestMs ?? null;
}
