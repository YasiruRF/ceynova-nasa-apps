/**
 * Mission planner logic (pure). The user sets their own requirements; nothing here is a NASA threshold.
 * Requirements become a ConstraintProfile and each scenario is scored by core/scoring.ts evaluate().
 */
import { evaluate } from './scoring';
import type { Constraints, EvaluationResult } from './scoringTypes';
import type { MetricsResult } from './types';

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
export const MAX_SCENARIOS = 6;

/** What the user typed. null means "not required". Percent and hours, as shown in the form. */
export interface Requirements {
  durationDays: number;
  minSunPct: number | null;
  minBothPct: number | null;
  maxDarknessHours: number | null;
  maxEarthBlackoutHours: number | null;
}

export interface PlannerScenario {
  id: string;
  siteId: string;
  startMs: number;
}

export const DEFAULT_REQUIREMENTS: Requirements = {
  durationDays: 14,
  minSunPct: null,
  minBothPct: null,
  maxDarknessHours: null,
  maxEarthBlackoutHours: null,
};

const finite = (v: number | null): v is number => v !== null && Number.isFinite(v) && v >= 0;

export function toConstraints(r: Requirements): Constraints {
  const c: { -readonly [K in keyof Constraints]: number } = {};
  if (finite(r.minSunPct) && r.minSunPct <= 100) c.minSunFraction = r.minSunPct / 100;
  if (finite(r.minBothPct) && r.minBothPct <= 100) c.minBothFraction = r.minBothPct / 100;
  if (finite(r.maxDarknessHours)) c.maxDarknessMs = r.maxDarknessHours * HOUR_MS;
  if (finite(r.maxEarthBlackoutHours)) c.maxEarthBlackoutMs = r.maxEarthBlackoutHours * HOUR_MS;
  return c;
}

export const durationMs = (r: Requirements): number => Math.max(1, r.durationDays) * DAY_MS;
export const hasRequirements = (r: Requirements): boolean => Object.keys(toConstraints(r)).length > 0;

/** Scores one scenario, or null when no requirement is set (then only the metrics are shown). */
export function scoreScenario(r: Requirements, metrics: MetricsResult): EvaluationResult | null {
  if (!hasRequirements(r)) return null;
  return evaluate({ durationMs: durationMs(r), constraints: toConstraints(r) }, metrics);
}

export interface PlannerRow {
  name: string;
  outcome: EvaluationResult['outcome'];
  /** Cautious share of the window with the Sun above terrain horizon, or null when incomplete. */
  sunFraction: number | null;
}

/**
 * One sentence per fact, each straight from computed values. No recommendation is made beyond
 * "meets your requirements" because sunlight and Earth visibility are not a landing-safety assessment.
 */
export function plannerSummary(rows: PlannerRow[], required: boolean): string[] {
  if (rows.length === 0) return [];
  const lines: string[] = [];
  if (required) {
    const done = rows.filter((x) => x.outcome !== null);
    const confirmed = done.filter((x) => x.outcome === 'Confirmed');
    const possible = done.filter((x) => x.outcome === 'Possible');
    lines.push(
      `${confirmed.length} of ${rows.length} scenarios meet your requirements on the cautious reading` +
        (possible.length ? `, and ${possible.length} more only on the optimistic reading.` : '.'),
    );
  }
  const withSun = rows.filter((x): x is PlannerRow & { sunFraction: number } => x.sunFraction !== null);
  if (withSun.length >= 2) {
    const best = withSun.reduce((a, b) => (b.sunFraction > a.sunFraction ? b : a));
    lines.push(`${best.name} has the largest share of the window with the Sun above terrain horizon (${(best.sunFraction * 100).toFixed(0)}%, cautious).`);
  }
  return lines;
}

export const newId = (n: number): string => `s${n}`;
