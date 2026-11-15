import { EPHEMERIS_COVERAGE_YEARS } from './config';
import { formatDuration, formatPercent } from './format';
import type { Interval, LanderClass, Scenario, Tier } from './types';

/**
 * Scenarios and the difference between two of them (T3.7, Part 8). Pure; no DOM.
 *
 * A scenario is (site, start, duration, lander class). Comparison always has two, A and B. B starts as a
 * copy of A with ONE thing changed: the site, or the start date (a delay), the duration or the lander
 * class. The two are aligned by elapsed mission time: both start at T+0 and absolute dates only appear
 * in labels. Difference text comes from the templates below and is filled only from computed values.
 * It never says better or best and never forms a score: Part 8 forbids a composite.
 */

const DAY_MS = 86_400_000;

export type ScenarioChange =
  | { kind: 'site'; fromName: string; toName: string }
  | { kind: 'start'; shiftDays: number }
  | { kind: 'duration' }
  | { kind: 'lander'; from: LanderClass; to: LanderClass };

/** A cautious value and its optimistic partner (Part 6). Only the cautious end is used in text. */
export interface Range {
  cautious: number;
  optimistic: number;
}

/** The part of the Part 6 metric set the difference text reads. The real and mock metrics both satisfy it. */
export interface ScenarioMetrics {
  windowMs: number;
  sun: { visibleFraction: Range; longestOutageMs: Range };
  earth: { visibleFraction: Range; longestOutageMs: Range };
  bothFraction: Range;
}

export const withSite = (a: Scenario, siteId: string): Scenario => ({ ...a, siteId });

export const withLander = (a: Scenario, landerClass: LanderClass): Scenario => ({ ...a, landerClass });

/** B as "A shifted by N days" (Part 8). A negative shift starts earlier. */
export const shiftStart = (a: Scenario, days: number): Scenario => ({ ...a, startMs: a.startMs + Math.round(days * DAY_MS) });

/** Elapsed mission time of an absolute time in a scenario; negative before its start. */
export const elapsedMs = (s: Scenario, tMs: number): number => tMs - s.startMs;

/** Intervals moved to elapsed time, so A and B can be drawn on one axis starting at T+0. */
export function toElapsed(intervals: Interval[], s: Scenario): Interval[] {
  return intervals.map((iv) => ({ ...iv, startMs: iv.startMs - s.startMs, endMs: iv.endMs - s.startMs }));
}

/**
 * Message when the scenario's window leaves the years that have an ephemeris file, or null when it fits.
 * Part 8: dates outside the loaded range are disabled with a message.
 */
export function coverageMessage(s: Scenario): string | null {
  const fits = EPHEMERIS_COVERAGE_YEARS.some(
    ({ first, last }) => s.startMs >= Date.UTC(first, 0, 1) && s.startMs + s.durationMs <= Date.UTC(last + 1, 0, 1),
  );
  if (fits) return null;
  const runs = EPHEMERIS_COVERAGE_YEARS.map(({ first, last }) => (first === last ? `${first}` : `${first} to ${last}`)).join(', ');
  return `The Sun and Earth positions cover ${runs}. This window is outside that range.`;
}

const TIER_NAME: Record<Tier, string> = {
  terrain_20m: 'terrain-aware at 20 m',
  terrain_60m: 'terrain-aware at 60 m',
  terrain_80m: 'terrain-aware at 80 m',
  geometric: 'geometric with a flat horizon',
};

/**
 * Fidelity-mismatch warning (Part 8): shown whenever the two scenarios do not use the same tier, because
 * a difference between them may then come from the method and not from the Moon.
 */
export function fidelityWarning(a: Tier, b: Tier): string | null {
  if (a === b) return null;
  return `Scenario A is ${TIER_NAME[a]} and scenario B is ${TIER_NAME[b]}. Part of any difference below may come from the method, not from the Moon.`;
}

function lead(c: ScenarioChange): string {
  switch (c.kind) {
    case 'site':
      return `${c.toName} instead of ${c.fromName}`;
    case 'start': {
      const n = Math.abs(c.shiftDays);
      const unit = n === 1 ? 'day' : 'days';
      return c.shiftDays === 0 ? 'Same start' : c.shiftDays > 0 ? `Starting ${n} ${unit} later` : `Starting ${n} ${unit} earlier`;
    }
    case 'duration':
      return 'With a different window length';
    case 'lander':
      return `${c.to} lander class instead of ${c.from}`;
  }
}

const arrow = (x: string, y: string) => (x === y ? `${x}, unchanged` : `${x} → ${y}`);

/**
 * Difference chips: one sentence per theme, the cautious value first, both ends labelled "cautious".
 * When the windows have the same length the Sun and Earth shares read as times, as in Part 8's example;
 * otherwise they read as percentages so the two stay comparable.
 */
export function differenceChips(change: ScenarioChange, a: ScenarioMetrics, b: ScenarioMetrics): string[] {
  const sameWindow = a.windowMs === b.windowMs;
  const share = (m: ScenarioMetrics, r: Range) => (sameWindow ? formatDuration(r.cautious * m.windowMs) : formatPercent(r.cautious));
  const head = lead(change);
  return [
    `${head}: Sun above terrain horizon ${arrow(share(a, a.sun.visibleFraction), share(b, b.sun.visibleFraction))} (cautious); ` +
      `longest darkness ${arrow(formatDuration(a.sun.longestOutageMs.cautious), formatDuration(b.sun.longestOutageMs.cautious))}.`,
    `${head}: line of sight to Earth ${arrow(share(a, a.earth.visibleFraction), share(b, b.earth.visibleFraction))} (cautious); ` +
      `longest blackout ${arrow(formatDuration(a.earth.longestOutageMs.cautious), formatDuration(b.earth.longestOutageMs.cautious))}.`,
    `${head}: both Sun and Earth visible ${arrow(share(a, a.bothFraction), share(b, b.bothFraction))} (cautious).`,
  ];
}
