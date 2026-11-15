import { useEffect, useMemo, useState } from 'react';
import { WEIGHTS, candidateSites, candidateStarts, durationMs, notChecked, pick, rank, regionOf, whyLines, REGION_LABEL, DARK_LIMIT_H, SILENCE_LIMIT_H, type Answers, type Pick_ } from '../../core/missionAdvisor';
import { formatDuration } from '../../core/format';
import { coverageMessage } from '../../core/scenario';
import type { Outcome } from '../../core/scoringTypes';
import type { Scenario, Site } from '../../core/types';
import { useScience } from '../../data/scienceClient';
import { SourceTag } from '../components';
import { TIER_LABEL } from '../MoonView/labels';
import { Donut, DayBars } from './graphics';
import { summarize } from './options';
import '../workspace.css';
import './AdvisorResults.css';

export interface AdvisorResultsProps {
  answers: Answers;
  sites: Site[];
  /** Selects the site on the Moon and moves the clock window to the stay. */
  onShow: (startMs: number, durationMs: number, siteId: string) => void;
  onEdit: () => void;
  /** Pin rings on the Moon: outcome per site, or null to clear. */
  onOutcomes: (o: Record<string, Outcome> | null) => void;
}

const VERDICT: Record<Outcome, string> = { Confirmed: 'Fits your mission', Possible: 'Might fit', Fail: 'Does not fit' };
const date = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const pct = (v: number) => `${Math.round(v * 100)}%`;

/**
 * The answer, next to the Moon: the best match first with pictures of its Sun and Earth timeline, then
 * the other sites at a glance. Pins on the Moon carry the same verdicts. Everything is computed by the
 * same science store as the rest of the app; the ranking rule is stated at the bottom.
 */
export function AdvisorResults({ answers, sites, onShow, onEdit, onOutcomes }: AdvisorResultsProps) {
  const science = useScience();
  const version = science.version();
  const [focus, setFocus] = useState<string | null>(null);
  const dur = durationMs(answers);

  const view = useMemo(() => {
    const pool = candidateSites(answers, sites);
    const starts = candidateStarts(answers);
    const picks: Pick_[] = [];
    let total = 0, done = 0;
    const notes = new Set<string>();
    for (const site of pool) {
      for (const startMs of starts) {
        total++;
        const sc: Scenario = { siteId: site.id, landerClass: 'medium', startMs, durationMs: dur };
        const cov = coverageMessage(sc);
        if (cov) { done++; notes.add(cov); continue; }
        const r = science.scenario(sc);
        if (!r) continue;
        done++;
        const p = pick(answers, site, startMs, r.metrics);
        if (p) picks.push(p);
      }
    }
    return { pool, picks, ranked: rank(picks), total, done, notes: [...notes] };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `version` changes when a result arrives
  }, [answers, sites, science, version, dur]);

  const { ranked } = view;
  const outcomeKey = JSON.stringify(ranked.map((p) => [p.site.id, p.outcome]));
  useEffect(() => {
    const m: Record<string, Outcome> = {};
    for (const p of ranked) if (p.outcome) m[p.site.id] = p.outcome;
    onOutcomes(Object.keys(m).length ? m : null);
    return () => onOutcomes(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the serialised outcomes, not the array identity
  }, [outcomeKey]);

  const top = ranked.find((p) => p.site.id === focus) ?? ranked[0] ?? null;
  const detail = top ? science.scenario({ siteId: top.site.id, landerClass: 'medium', startMs: top.startMs, durationMs: dur }) : null;
  const anyFits = ranked.some((p) => p.outcome === 'Confirmed');
  const [ws, we, wb] = WEIGHTS[answers.priority];
  const dl = DARK_LIMIT_H[answers.power], sl = SILENCE_LIMIT_H[answers.silence];

  return (
    <div className="ws-stack ar">
      <div className="ws-row">
        <SourceTag source="derived" />
        <SourceTag source="assumption" />
        <button type="button" className="ws-toggle" style={{ marginLeft: 'auto' }} onClick={onEdit}>
          Change answers
        </button>
      </div>
      <p className="ar-lead">{summarize(answers)}</p>

      {view.pool.length === 0 && <p className="ws-empty">No site matches your region and terrain choices. Change your answers to widen the search.</p>}
      {view.total > 0 && view.done < view.total && (
        <p className="ws-summary" role="status">
          Checking sites: {view.done} of {view.total}
          <span className="ar-progress" aria-hidden="true"><span style={{ width: `${(view.done / view.total) * 100}%` }} /></span>
        </p>
      )}
      {view.notes.map((n) => <p key={n} className="ar-warn" role="status">{n}</p>)}
      {ranked.length > 0 && !anyFits && sizeNote(answers) && <p className="ar-warn" role="status">No site meets all your limits. These are the closest.</p>}

      {top && (
        <article className="ar-top" aria-label={`Site: ${top.site.name}`}>
          <p className="ar-rank">{ranked[0] === top ? 'Best match' : `Match number ${ranked.indexOf(top) + 1}`}</p>
          <h2 className="ar-name">{top.site.name}</h2>
          <p className="ar-meta">
            {REGION_LABEL[regionOf(top.site)]}. Land on {date(top.startMs)}, stay {answers.stayDays} days. {detail ? TIER_LABEL[detail.tier] : TIER_LABEL[top.site.tier]}.
          </p>
          {top.outcome ? (
            <p className="ar-verdict" data-outcome={top.outcome}><span className="ar-verdict__mark" aria-hidden="true" />{VERDICT[top.outcome]}</p>
          ) : (
            <p className="ar-verdict" data-outcome="none"><span className="ar-verdict__mark" aria-hidden="true" />Compared, no hard limits set</p>
          )}

          <div className="ar-donuts">
            <Donut value={top.sun} label="Sun is up" tone="sun" />
            <Donut value={top.earth} label="Earth in view" tone="earth" />
            <Donut value={top.both} label="Both at once" tone="both" />
          </div>

          {detail ? (
            <DayBars sun={detail.sun} earth={detail.earth} both={detail.both} startMs={top.startMs} endMs={top.startMs + dur} />
          ) : (
            <p className="ws-summary" role="status">Drawing the timeline…</p>
          )}

          <h3 className="ws-h">Why</h3>
          <ul className="ar-why">{whyLines(answers, top).map((l) => <li key={l}>{l}</li>)}</ul>

          {top.checks.length > 0 && (
            <ul className="ar-checks" aria-label="Your limits">
              {top.checks.map((c) => {
                const ok = c.status === 'complete' && c.pass.cautious;
                const maybe = c.status === 'complete' && !c.pass.cautious && c.pass.optimistic;
                return (
                  <li key={c.key}>
                    <span className="ar-checks__mark" data-ok={ok ? 'yes' : maybe ? 'maybe' : 'no'} aria-hidden="true" />
                    <span>
                      {c.key === 'maxDarknessMs' ? 'Darkness your lander can ride out' : 'Silence from Earth you accept'}: {c.limit === 0 ? 'none' : `up to ${formatDuration(c.limit)}`}.{' '}
                      {c.status === 'complete' ? `Here: ${formatDuration(c.value.cautious)}. ${ok ? 'Within your limit.' : maybe ? 'Within it only on the optimistic reading.' : 'Over your limit.'}` : 'Not available.'}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
          {top.checks.length === 0 && dl === null && sl === null && <p className="ar-meta">You set no darkness or silence limit, so sites are ordered by how much Sun and Earth they get.</p>}

          {detail?.tier === 'geometric' && (
            <p className="ar-warn" role="note">Flat-horizon estimate: hills and crater rims are ignored here, so this can look better than it really is.</p>
          )}
          <button type="button" className="ar-show" onClick={() => onShow(top.startMs, dur, top.site.id)}>
            Show on the Moon
          </button>
        </article>
      )}

      {ranked.length > 1 && (
        <section aria-label="All sites at a glance" className="ar-glance">
          <h3 className="ws-h">All sites at a glance</h3>
          <ol className="ar-list">
            {ranked.map((p, i) => (
              <li key={p.site.id}>
                <button type="button" className="ar-row" aria-pressed={p === top} onClick={() => setFocus(p.site.id)}>
                  <span className="ar-row__n">{i + 1}</span>
                  <span className="ar-row__main">
                    <span className="ar-row__name">{p.site.name}</span>
                    <span className="ar-row__sub">
                      {p.outcome ? VERDICT[p.outcome] : 'No hard limits'}. {date(p.startMs)}. Sun {pct(p.sun)}, Earth {pct(p.earth)}.
                    </span>
                    <span className="ar-mini" aria-hidden="true">
                      <span className="ar-mini__bar" data-tone="sun" style={{ width: pct(p.sun) }} />
                      <span className="ar-mini__bar" data-tone="earth" style={{ width: pct(p.earth) }} />
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </section>
      )}

      <details className="ar-more" open>
        <summary>What we could not check</summary>
        <ul>{notChecked(answers).map((n) => <li key={n}>{n}</li>)}</ul>
      </details>
      <details className="ar-more">
        <summary>How we ranked</summary>
        <p>
          Sites that meet every limit you set on the cautious reading come first, then those that meet them only on the optimistic reading, then the rest.
          Inside a group we use a weighted share of the stay: Sun {Math.round(ws * 100)}%, Earth {Math.round(we * 100)}%, both together {Math.round(wb * 100)}%. These weights are our assumption.
        </p>
        <p>Sun and Earth visibility are geometric. They are not a power figure, a communications link or a landing-safety assessment.</p>
      </details>
    </div>
  );
}

/** True when the user set at least one limit, so "no site meets them" is a meaningful thing to say. */
function sizeNote(a: Answers): boolean {
  return DARK_LIMIT_H[a.power] !== null || SILENCE_LIMIT_H[a.silence] !== null;
}
