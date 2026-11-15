import { useId } from 'react';
import { EXAMPLE_PROFILES } from '../../core/scoring';
import type { LanderClass, Outcome, Site } from '../../core/types';
import { requestFailure, type ScienceStore } from '../../data/science';
import { ScienceRetry } from '../ScienceRetry';
import { Chip, SourceTag } from '../components';
import { Help } from '../Learn/Learn';
import { TIER_LABEL } from '../MoonView/labels';
import { smoothly } from '../smooth';
import '../workspace.css';
import '../Compare/Compare.css';
import '../SitePicker/SitePicker.css';

const GROUPS: ReadonlyArray<{ outcome: Outcome; ring: string; note: string }> = [
  { outcome: 'Confirmed', ring: 'sp-ring--confirmed', note: 'passes at the cautious end' },
  { outcome: 'Possible', ring: 'sp-ring--possible', note: 'passes only at the optimistic end' },
  { outcome: 'Fail', ring: 'sp-ring--fail', note: 'passes at neither end' },
];

/** Sites grouped by outcome, in catalogue order. Sites still being computed are returned separately. */
export function groupByOutcome(sites: readonly Site[], outcomes: Record<string, Outcome>) {
  const groups: Record<Outcome, Site[]> = { Confirmed: [], Possible: [], Fail: [] };
  const pending: Site[] = [];
  for (const s of sites) {
    const o = outcomes[s.id];
    if (o) groups[o].push(s);
    else pending.push(s);
  }
  return { groups, pending };
}

export interface FindSitesProps {
  sites: Site[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  /** Active example profile; its outcomes also recolour the Moon pins (T4.7). */
  profileId: string | null;
  onProfile: (id: string | null) => void;
  outcomes: Record<string, Outcome> | null;
  windowStartMs: number;
  /** What the outcome grouping needs to compute scenarios. */
  challenges: { landerClass?: LanderClass; startMs: number; science: Pick<ScienceStore, 'scenario'> & Partial<Pick<ScienceStore, 'bodyState' | 'retry'>> };
}

/**
 * Find sites by example profile: pick a profile and every curated site is grouped Confirmed, Possible or
 * Fail for the window that starts at the clock window's start.
 * Sites are grouped by mission need for this window only; there are no fixed categories.
 */
export function FindSites({ sites, selectedId, onSelect, profileId, onProfile, outcomes, challenges }: FindSitesProps) {
  const uid = useId();
  const profile = EXAMPLE_PROFILES.find((p) => p.id === profileId) ?? null;
  const { groups, pending } = groupByOutcome(sites, outcomes ?? {});
  const unavailable = profile ? pending.flatMap((site) => {
    const scenario = { siteId: site.id, landerClass: challenges.landerClass ?? 'medium' as const,
      startMs: challenges.startMs, durationMs: profile.durationMs };
    const result = challenges.science.scenario(scenario);
    const error = requestFailure(challenges.science, scenario);
    return result || error ? [{ site, scenario, error }] : [];
  }) : [];
  const computingCount = pending.length - unavailable.length;
  const tiers = new Set(sites.map((s) => s.tier));

  return (
    <div className="ws-stack">
      <div className="ws-field">
        <label className="ws-label" htmlFor={`${uid}-profile`}>Mission profile</label>
        <select
          id={`${uid}-profile`}
          className="ws-input sp-select"
          value={profileId ?? ''}
          onChange={(e) => {
            const id = e.target.value || null;
            smoothly(() => onProfile(id));
          }}
        >
          <option value="">Choose an example profile</option>
          {EXAMPLE_PROFILES.map((p) => (
            <option key={p.id} value={p.id}>{p.name} (example profile)</option>
          ))}
        </select>
      </div>
      {!profile && <p className="ws-empty">Choose a profile to group the sites by outcome. The Moon pins are recoloured to match.</p>}
      {profile && (
        <>
          <div className="ws-row">
            <SourceTag source="derived" />
            <SourceTag source="assumption" />
            <Help id="states" />
          </div>
          <p className="ws-summary">
            Example profile, not a mission requirement. Window: {Math.round(profile.durationMs / 8_640_000) / 10} days from the start of the clock window. Judged at the cautious end.
          </p>
          {tiers.size > 1 && (
            <p className="ws-note" data-tone="warn">
              The sites in this list do not all use the same method: some are terrain-aware and some use a geometric flat horizon. A difference between them may come from the method.
            </p>
          )}
          {GROUPS.map((g) => (
            <section key={g.outcome} aria-label={g.outcome}>
              <h3 className="ws-h ws-row"><span className={`sp-ring ${g.ring}`} /> {g.outcome}: {g.note} ({groups[g.outcome].length})</h3>
              {groups[g.outcome].length === 0 ? (
                <p className="ws-summary">No site.</p>
              ) : (
                <ul className="sp-list">
                  {groups[g.outcome].map((s) => (
                    <li key={s.id}>
                      <button type="button" className="sp-item" aria-pressed={s.id === selectedId} onClick={() => onSelect(s.id)}>
                        <span className="sp-item__name">{s.name}</span>
                        <span className="sp-item__tier"><Chip>{TIER_LABEL[s.tier]}</Chip></span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}
          {computingCount > 0 && <p className="ws-summary" role="status">Computing {computingCount} more {computingCount === 1 ? 'site' : 'sites'}…</p>}
          {unavailable.map(({ site, scenario, error }) => <div key={site.id}>
            {error ? <ScienceRetry science={challenges.science} scenario={scenario} />
              : <p role="status">{site.name}: incomplete coverage; full-window outcome unavailable.</p>}
          </div>)}
        </>
      )}
    </div>
  );
}
