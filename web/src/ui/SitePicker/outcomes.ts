import type { Site } from '../../core/types';
import { mockEvaluate, type MissionProfile, type Outcome } from '../../mock';
import { mockScenarioResult } from '../Compare/mockScenario';

/**
 * Outcome of the active example profile at every site (T4.7, Part 8). Confirmed passes at the cautious end of
 * every constraint, Possible passes only at the optimistic end, Fail passes at neither: the same rule as game
 * scoring. MOCK until core/scoring.ts (T2.6) and the real intervals land; the call shape is the same.
 */
export function profileOutcomes(
  sites: readonly Site[],
  profile: Pick<MissionProfile, 'constraints' | 'durationMs'>,
  startMs: number,
): Record<string, Outcome> {
  const out: Record<string, Outcome> = {};
  for (const s of sites) {
    const r = mockScenarioResult({ siteId: s.id, landerClass: 'medium', startMs, durationMs: profile.durationMs }, s.tier);
    out[s.id] = mockEvaluate(profile, r.metrics);
  }
  return out;
}

/** Plain-text counts for the legend and the screen-reader summary. */
export function outcomeSummary(o: Record<string, Outcome>): string {
  const n = (k: Outcome) => Object.values(o).filter((v) => v === k).length;
  return `${n('Confirmed')} Confirmed, ${n('Possible')} Possible, ${n('Fail')} Fail`;
}
