import { evaluate } from '../../core/scoring';
import type { LanderClass, MissionProfile, Outcome, Site } from '../../core/types';
import type { ScienceStore } from '../../data/science';

/**
 * Outcome of the active example profile at every site (T4.7, Part 8). Confirmed passes at the cautious end of
 * every constraint, Possible passes only at the optimistic end, Fail passes at neither: the same rule as game
 * scoring. A site whose intervals are still being computed is left out until they arrive.
 */
export function profileOutcomes(
  sites: readonly Site[],
  profile: Pick<MissionProfile, 'constraints' | 'durationMs'>,
  startMs: number,
  science: Pick<ScienceStore, 'scenario'>,
  landerClass: LanderClass = 'medium',
): Record<string, Outcome> {
  const out: Record<string, Outcome> = {};
  for (const s of sites) {
    const r = science.scenario({ siteId: s.id, landerClass, startMs, durationMs: profile.durationMs });
    if (r) {
      const res = evaluate(profile, r.metrics);
      if (res.status === 'complete') out[s.id] = res.outcome;
    }
  }
  return out;
}

/** Plain-text counts for the legend and the screen-reader summary. */
export function outcomeSummary(o: Record<string, Outcome>): string {
  const n = (k: Outcome) => Object.values(o).filter((v) => v === k).length;
  return `${n('Confirmed')} Confirmed, ${n('Possible')} Possible, ${n('Fail')} Fail`;
}
