import type { Site } from '../../core/types';
import type { PlannerState } from '../../core/planner';

/** Default window length when the caller gives none. */
export const DEFAULT_COMPARE_DURATION_MS = 14 * 86_400_000;

/**
 * Picks the two sites Compare shows. A is the user's choice, else the site selected on the Moon, else the
 * first site. B is the user's choice, but never the same site as A: it falls back to the first other site.
 */
export function resolvePair(
  sites: readonly Site[], aId: string | null, bId: string | null, preferredA: Site | null,
): { a: Site | null; b: Site | null } {
  const a = sites.find((s) => s.id === aId) ?? preferredA ?? sites[0] ?? null;
  const b = sites.find((s) => s.id === bId && s.id !== a?.id) ?? sites.find((s) => s.id !== a?.id) ?? null;
  return { a, b };
}

/**
 * The user's own planner limits as scoring constraints. Only the limits that map onto a computed metric
 * are included; with no limits given there are no constraints and Compare shows the raw numbers only.
 */
export function limitsToConstraints(limits: Pick<PlannerState, 'minSunPct' | 'maxDarknessHrs'> | undefined) {
  if (!limits) return null;
  return { minSunFraction: limits.minSunPct / 100, maxDarknessMs: Math.round(limits.maxDarknessHrs * 3_600_000) };
}
