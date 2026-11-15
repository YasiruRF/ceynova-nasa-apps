import { useMemo } from 'react';
import { candidateSites, durationMs, pickSite, rankSites, triage, type PlannerState, type SitePick } from '../../core/planner';
import { coverageMessage } from '../../core/scenario';
import type { LanderClass, Scenario, Site } from '../../core/types';
import { requestFailure } from '../../data/science';
import { useScience } from '../../data/scienceClient';

export interface Picks {
  ranked: SitePick[];
  counts: ReturnType<typeof triage>;
  total: number;
  done: number;
  /** Why some sites could not be checked (for example a date outside the ephemeris). */
  notes: string[];
  failures: Scenario[];
}

/**
 * Every candidate site at the plan's earliest date and length, read from the science store's cache (the same
 * numbers the rest of the app uses). Re-renders when a result arrives; sites still computing are counted.
 */
export function usePicks(plan: PlannerState, sites: Site[], landerClass: LanderClass = 'medium'): Picks {
  const science = useScience();
  const version = science.version();
  return useMemo(() => {
    const pool = candidateSites(plan, sites);
    const picks: SitePick[] = [];
    const notes = new Set<string>();
    let done = 0;
    const failures: Scenario[] = [];
    for (const site of pool) {
      const sc = { siteId: site.id, landerClass, startMs: plan.startMs, durationMs: durationMs(plan) };
      const cov = coverageMessage(sc);
      if (cov) { done++; notes.add(cov); continue; }
      const r = science.scenario(sc);
      if (!r) {
        const error = requestFailure(science, sc);
        if (error) { done++; failures.push(sc); notes.add(`${site.name}: calculation failed: ${error}`); }
        continue;
      }
      done++;
      const p = pickSite(plan, site, plan.startMs, r.metrics);
      if (p) picks.push(p);
      else notes.add(`${site.name}: incomplete scientific coverage; full-window comparison unavailable.`);
    }
    return { ranked: rankSites(picks), counts: triage(picks), total: pool.length, done, failures, notes: [...notes] };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `version` changes when a result arrives
  }, [plan.startMs, plan.durationDays, plan.minSunPct, plan.maxDarknessHrs, plan.minEarthPct, plan.comms, plan.region, plan.includeFlat, plan.priority, sites, science, version, landerClass]);
}

/** Pin rings on the Moon: the outcome for each site, text and ring style on the pin, not colour alone. */
export const outcomeMap = (p: Picks): Record<string, 'Confirmed' | 'Possible' | 'Fail'> =>
  Object.fromEntries(p.ranked.map((x) => [x.site.id, x.reading.outcome]));
