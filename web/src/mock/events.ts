import type { NextEventFinder } from '../core/clock';
import type { Interval, LanderClass } from '../core/types';
import type { EventRange } from './types';
import { mockIntervals } from './visibility';

/**
 * MOCK stand-in for core/events.ts (T2.4). CONTRACTS section 6 gives
 * `nextEvents(body, fromMs, searchLimitMs)`; the mock takes the body's
 * intervals instead of the body name because it has no other state.
 *
 * A rise is a marginal interval with blocked before it and clear after it; a
 * set is the reverse. Its range is that marginal interval. When no such
 * transition is found within the limit the answer is null: never invent one.
 */
export function mockNextEvents(
  intervals: Interval[],
  fromMs: number,
  searchLimitMs: number,
): { rise: EventRange | null; set: EventRange | null } {
  let rise: EventRange | null = null;
  let set: EventRange | null = null;
  const limit = fromMs + searchLimitMs;
  for (let i = 1; i < intervals.length - 1 && !(rise && set); i++) {
    const iv = intervals[i];
    if (iv.state !== 'marginal' || iv.endMs <= fromMs) continue;
    if (iv.startMs > limit) break;
    const before = intervals[i - 1].state;
    const after = intervals[i + 1].state;
    if (!rise && before === 'blocked' && after === 'clear') {
      rise = { kind: 'rise', earliestMs: iv.startMs, latestMs: iv.endMs };
    } else if (!set && before === 'clear' && after === 'blocked') {
      set = { kind: 'set', earliestMs: iv.startMs, latestMs: iv.endMs };
    }
  }
  return { rise, set };
}

/**
 * MOCK event finder for the clock's "step to next event" (CONTRACTS section 7).
 * Steps to the start of the event's range. If the clock is already inside that
 * range it looks for the one after, so a step always moves forward or reports none.
 */
export function mockEventFinder(
  site: { siteId: string; landerClass: LanderClass; marginDeg: number },
  windowStartMs: number,
  windowEndMs: number,
): NextEventFinder {
  const scenario = { siteId: site.siteId, landerClass: site.landerClass, startMs: windowStartMs, durationMs: windowEndMs - windowStartMs };
  const lists = {
    sun: mockIntervals('sun', scenario, site.marginDeg),
    earth: mockIntervals('earth', scenario, site.marginDeg),
  };
  return (body, kind, fromMs, limitMs) => {
    let from = fromMs;
    for (let guard = 0; guard < 2; guard++) {
      const ev = mockNextEvents(lists[body], from, limitMs - from)[kind];
      if (!ev) return null;
      if (ev.earliestMs > fromMs) return ev.earliestMs;
      from = ev.latestMs;
    }
    return null;
  };
}

/** Every rise and set in a list of intervals, in time order. Same rule as mockNextEvents. */
export function mockAllEvents(intervals: Interval[]): EventRange[] {
  const out: EventRange[] = [];
  for (let i = 1; i < intervals.length - 1; i++) {
    const iv = intervals[i];
    if (iv.state !== 'marginal') continue;
    const before = intervals[i - 1].state;
    const after = intervals[i + 1].state;
    if (before === 'blocked' && after === 'clear') out.push({ kind: 'rise', earliestMs: iv.startMs, latestMs: iv.endMs });
    else if (before === 'clear' && after === 'blocked') out.push({ kind: 'set', earliestMs: iv.startMs, latestMs: iv.endMs });
  }
  return out;
}
