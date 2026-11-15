import { formatDuration, formatPercent } from '../../core/format';
import { constraintChecks } from '../../core/scoring';
import type { ConstraintCheck, ConstraintKey, MissionProfile } from '../../core/types';
import type { ScenarioResult } from '../../data/science';

/**
 * Constraint rows for the compare view (T3.7, Part 8). Each constraint is judged at the CAUTIOUS end of
 * its range and shown with its margin, so a pass that is close reads as close. Wording stays inside the
 * fixed vocabulary: there is no overall score and no "best".
 */

export const CONSTRAINT_LABEL: Record<ConstraintKey, string> = {
  minSunFraction: 'Sun above terrain horizon, at least',
  maxDarknessMs: 'Longest darkness, at most',
  maxEarthBlackoutMs: 'Longest Earth blackout, at most',
  minBothFraction: 'Both Sun and Earth visible, at least',
};

const IS_FRACTION: Record<ConstraintKey, boolean> = {
  minSunFraction: true,
  maxDarknessMs: false,
  maxEarthBlackoutMs: false,
  minBothFraction: true,
};
const IS_MINIMUM: Record<ConstraintKey, boolean> = {
  minSunFraction: true,
  maxDarknessMs: false,
  maxEarthBlackoutMs: false,
  minBothFraction: true,
};

export const formatLimit = (key: ConstraintKey, v: number): string => (IS_FRACTION[key] ? formatPercent(v) : formatDuration(v));

/** How far the cautious value is from the limit, in words. Positive margin means it passes. */
export function marginText(c: ConstraintCheck): string {
  const slack = IS_MINIMUM[c.key] ? c.value.cautious - c.limit : c.limit - c.value.cautious;
  const amount = IS_FRACTION[c.key] ? `${Math.abs(slack * 100).toFixed(0)} points` : formatDuration(Math.abs(slack));
  if (slack === 0) return 'exactly at the limit';
  return slack > 0 ? `${amount} inside the limit` : `${amount} outside the limit`;
}

export interface ScenarioCheck {
  value: string;
  pass: boolean;
  margin: string;
}

export interface ConstraintRow {
  key: ConstraintKey;
  label: string;
  limit: string;
  a: ScenarioCheck;
  b: ScenarioCheck;
}

const one = (c: ConstraintCheck): ScenarioCheck => ({
  value: formatLimit(c.key, c.value.cautious),
  pass: c.passCautious,
  margin: marginText(c),
});

export function constraintRows(profile: Pick<MissionProfile, 'constraints'>, a: ScenarioResult, b: ScenarioResult): ConstraintRow[] {
  const ca = constraintChecks(profile.constraints, a.metrics);
  const cb = constraintChecks(profile.constraints, b.metrics);
  return ca.map((c, i) => ({
    key: c.key,
    label: CONSTRAINT_LABEL[c.key],
    limit: formatLimit(c.key, c.limit),
    a: one(c),
    b: one(cb[i]),
  }));
}
