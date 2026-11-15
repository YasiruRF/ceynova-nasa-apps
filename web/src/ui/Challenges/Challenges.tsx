import { evaluate, EXAMPLE_CHALLENGES, starsFor } from '../../core/scoring';
import type { LanderClass, Site } from '../../core/types';
import { requestFailure, type ScienceStore } from '../../data/science';
import { ScienceRetry } from '../ScienceRetry';
import { CONSTRAINT_LABEL, formatLimit, marginText } from '../Compare/constraintRows';
import { Chip, SourceTag } from '../components';
import { TIER_LABEL, formatUtc } from '../MoonView/labels';
import '../workspace.css';

export interface ChallengesProps {
  landerClass?: LanderClass;
  /** The player's site: the one selected on the Moon. */
  site: Site | null;
  /** The player's start date: the start of the clock window (set in the Date panel). */
  startMs: number;
  science: Pick<ScienceStore, 'scenario'> & Partial<Pick<ScienceStore, 'bodyState' | 'retry'>>;
}

const STAR_TEXT = ['no stars', '1 star of 2', '2 stars of 2'] as const;

/**
 * Game mode (T5.1, Part 8). Each preset is an example challenge: a fixed set of constraints. The
 * player chooses the site and the start date; the result comes from the uncertainty range only.
 * Confirmed passes at the cautious end (2 stars), Possible only at the optimistic end (1 star),
 * Fail at neither. No weights, and no metric outside Part 6.
 */
export function Challenges({ landerClass = 'medium', site, startMs, science }: ChallengesProps) {
  if (!site) return <p className="ws-empty">Select a site on the Moon to play. Change the start date in the Date panel.</p>;
  return (
    <div className="ws-stack">
      <div className="ws-row">
        <SourceTag source="derived" />
        <SourceTag source="assumption" />
      </div>
      <p className="ws-summary">
        Your pick: {site.name} <Chip>{TIER_LABEL[site.tier]}</Chip>, starting {formatUtc(startMs)}. Pick another site on the Moon or another start in the Date panel to try again.
      </p>
      {EXAMPLE_CHALLENGES.map((c) => {
        const scenario = { siteId: site.id, landerClass, startMs, durationMs: c.durationMs };
        const r = science.scenario(scenario);
        const error = requestFailure(science, scenario);
        const evaluation = r && evaluate(c, r.metrics);
        const stars = evaluation ? starsFor(evaluation.outcome) : 0;
        const outcomeLabel = evaluation ? (evaluation.status === 'complete' ? evaluation.outcome : 'Incomplete') : '';
        return (
          <section key={c.id} className="ws-note" aria-label={c.name}>
            <h3 className="ws-h">{c.name} · example challenge · {c.durationMs / 86_400_000} days</h3>
            {error ? <ScienceRetry science={science} scenario={scenario} /> : !r || !evaluation ? (
              <p className="ws-summary" role="status">Computing…</p>
            ) : (
              <>
                <p className="ws-p">
                  <strong aria-label={`${outcomeLabel}, ${STAR_TEXT[stars]}`}>{'★'.repeat(stars)}{'☆'.repeat(2 - stars)} {outcomeLabel}</strong>
                </p>
                <ul className="ws-p" style={{ paddingLeft: 18 }}>
                  {evaluation.checks.map((k) => (
                    <li key={k.key}>
                      {k.status === 'complete'
                        ? `${CONSTRAINT_LABEL[k.key]} ${formatLimit(k.key, k.limit)}: cautious ${formatLimit(k.key, k.value.cautious)}, ${k.pass.cautious ? 'pass' : 'fail'} (${marginText(k)})`
                        : `${CONSTRAINT_LABEL[k.key]} ${formatLimit(k.key, k.limit)}: incomplete coverage`}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        );
      })}
    </div>
  );
}
