import { useEffect, useState } from 'react';
import { GEOMETRIC_WARNING, WEIGHTS, durationMs, formatDate, regionOf, type Outcome, type PlannerState, type SitePick } from '../../core/planner';
import type { LanderClass, Site } from '../../core/types';
import { useScience } from '../../data/scienceClient';
import { SourceTag } from '../components';
import { TIER_LABEL } from '../MoonView/labels';
import { DayBars, Donut } from './graphics';
import { labelOf, REGION } from './options';
import { outcomeMap, usePicks } from './usePicks';
import '../workspace.css';
import './WhereToLand.css';

export interface WhereToLandProps {
  landerClass?: LanderClass;
  plan: PlannerState;
  sites: Site[];
  /** Makes the site the planner's target (and the app's selected site). */
  onTarget: (siteId: string) => void;
  /** Selects the site and moves the clock window to its stay. */
  onShow: (startMs: number, durationMs: number, siteId: string) => void;
  /** Pin rings on the Moon, or null to clear. */
  onOutcomes: (o: Record<string, Outcome> | null) => void;
  onEdit: () => void;
}

const VERDICT: Record<Outcome, string> = { Confirmed: 'Confirmed', Possible: 'Possible', Fail: 'Fail' };
const SENTENCE: Record<Outcome, string> = {
  Confirmed: 'Meets every limit, even on the cautious reading.',
  Possible: 'Meets every limit only on the optimistic reading.',
  Fail: 'Misses at least one limit, even on the optimistic reading.',
};
const hrs = (h: number) => (h < 1 ? `${Math.round(h * 60)} min` : h < 48 ? `${Math.round(h)} h` : `${(h / 24).toFixed(1)} d`);
const p0 = (v: number) => `${Math.round(v)}%`;

/** Plain sentences for one result, each from a computed value. */
export function whyLines(plan: PlannerState, p: SitePick): string[] {
  const r = p.reading;
  const dark = r.checks.find((c) => c.key === 'darkness');
  const earth = r.checks.find((c) => c.key === 'earth');
  const out = [
    `Sun above terrain horizon for ${p0(r.sunPct.cautious)} of your ${plan.durationDays}-day stay (cautious), against your ${plan.minSunPct}% limit. The longest darkness is ${hrs(r.darknessHrs.cautious)}, against your ${plan.maxDarknessHrs} h limit${dark?.passCautious ? '.' : dark?.passOptimistic ? ', met only on the optimistic reading.' : ', which it exceeds.'}`,
  ];
  out.push(
    earth
      ? `Line of sight to Earth for ${p0(r.earthPct.cautious)} of the stay (cautious), against your ${plan.minEarthPct}% limit${earth.passCautious ? '.' : earth.passOptimistic ? ', met only on the optimistic reading.' : ', which it misses.'}`
      : `Line of sight to Earth for ${p0(r.earthPct.cautious)} of the stay (cautious). Your limit is not checked because a lunar relay is assumed.`,
  );
  out.push(`Both Sun and Earth visible together for ${p0(r.bothPct.cautious)} of the time.`);
  return out;
}

/**
 * Right-hand panel: where to land, from the planner's limits. The top match is drawn in full (rings, timelines,
 * why); every other site is one tap away. The Moon's pins carry the same Confirmed, Possible or Fail rings.
 */
export function WhereToLand({ landerClass = 'medium', plan, sites, onTarget, onShow, onOutcomes, onEdit }: WhereToLandProps) {
  const science = useScience();
  const picks = usePicks(plan, sites, landerClass);
  const [focus, setFocus] = useState<string | null>(null);
  const { ranked } = picks;
  const key = JSON.stringify(ranked.map((p) => [p.site.id, p.reading.outcome]));
  useEffect(() => {
    onOutcomes(ranked.length ? outcomeMap(picks) : null);
    return () => onOutcomes(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the serialised outcomes
  }, [key]);

  const top = ranked.find((p) => p.site.id === focus) ?? ranked.find((p) => p.site.id === plan.siteId) ?? ranked[0] ?? null;
  const dur = durationMs(plan);
  const detail = top ? science.scenario({ siteId: top.site.id, landerClass, startMs: top.startMs, durationMs: dur }) : null;
  const [ws, we, wb] = WEIGHTS[plan.priority];
  const tier = detail?.tier ?? top?.site.tier;

  return (
    <div className="ws-stack ar">
      <div className="ws-row">
        <SourceTag source="derived" />
        <SourceTag source="assumption" />
        <button type="button" className="ws-toggle" style={{ marginLeft: 'auto' }} onClick={onEdit}>
          Change limits
        </button>
      </div>

      <section className="ar-triage" aria-label="Site triage">
        {(['Confirmed', 'Possible', 'Fail'] as const).map((o) => (
          <p key={o} className="ar-triage__cell" data-outcome={o}>
            <span className="ar-verdict__mark" aria-hidden="true" data-outcome={o} />
            <strong>{picks.counts[o]}</strong> {VERDICT[o]}
          </p>
        ))}
      </section>
      <p className="ar-lead">
        {picks.total} candidate sites from {formatDate(plan.startMs)} for {plan.durationDays} days. Cautious reading first.
      </p>

      {picks.total === 0 && <p className="ws-empty">No site matches your region and terrain choices. Widen them in step 1.</p>}
      {picks.total > 0 && picks.done < picks.total && (
        <p className="ws-summary" role="status">
          Checking sites: {picks.done} of {picks.total}
          <span className="ar-progress" aria-hidden="true"><span style={{ width: `${(picks.done / picks.total) * 100}%` }} /></span>
        </p>
      )}
      {picks.failures.length > 0 && <button type="button" className="ws-btn" onClick={() => {
        for (const scenario of picks.failures) science.retry(scenario);
      }}>Retry failed calculations</button>}
      {picks.notes.map((n) => <p key={n} className="ar-warn" role="status">{n}</p>)}
      {ranked.length > 0 && picks.counts.Confirmed === 0 && <p className="ar-warn" role="status">No site is Confirmed against these limits. The closest are listed first.</p>}

      {top && (
        <article className="ar-top" aria-label={`Site: ${top.site.name}`}>
          <p className="ar-rank">{ranked[0] === top ? 'Top match' : `Match number ${ranked.indexOf(top) + 1}`}</p>
          <h2 className="ar-name">{top.site.name}</h2>
          <p className="ar-meta">
            {labelOf(REGION, regionOf(top.site))}. Touchdown {formatDate(top.startMs)}, stay {plan.durationDays} days. {TIER_LABEL[tier ?? top.site.tier]}.
          </p>
          <p className="ar-verdict" data-outcome={top.reading.outcome}>
            <span className="ar-verdict__mark" aria-hidden="true" data-outcome={top.reading.outcome} />
            {VERDICT[top.reading.outcome]}
          </p>
          <p className="ar-meta">{SENTENCE[top.reading.outcome]}</p>

          <div className="ar-donuts">
            <Donut value={top.reading.sunPct.cautious / 100} label="Sun above terrain horizon" tone="sun" />
            <Donut value={top.reading.earthPct.cautious / 100} label="Line of sight to Earth" tone="earth" />
            <Donut value={top.reading.bothPct.cautious / 100} label="Both Sun and Earth visible" tone="both" />
          </div>
          {detail ? (
            <DayBars sun={detail.sun} earth={detail.earth} both={detail.both} startMs={top.startMs} endMs={top.startMs + dur} />
          ) : (
            <p className="ws-summary" role="status">Drawing the timeline…</p>
          )}

          <h3 className="ws-h">Why</h3>
          <ul className="ar-why">{whyLines(plan, top).map((l) => <li key={l}>{l}</li>)}</ul>
          <ul className="ar-checks" aria-label="Your limits">
            {top.reading.checks.map((c) => (
              <li key={c.key}>
                <span className="ar-checks__mark" data-ok={c.passCautious ? 'yes' : c.passOptimistic ? 'maybe' : 'no'} aria-hidden="true" />
                <span>
                  {c.label}: {c.comparison === 'min' ? 'at least' : 'at most'} {c.limit}{c.unit === '%' ? '%' : ' h'}. Cautious {c.unit === '%' ? p0(c.value.cautious) : hrs(c.value.cautious)}, optimistic {c.unit === '%' ? p0(c.value.optimistic) : hrs(c.value.optimistic)}.{' '}
                  {c.passCautious ? 'Within the limit.' : c.passOptimistic ? 'Within it only on the optimistic reading.' : 'Outside the limit.'}
                </span>
              </li>
            ))}
          </ul>
          {tier === 'geometric' && <p className="ar-warn" role="note">{GEOMETRIC_WARNING}</p>}
          <div className="ar-actions">
            <button type="button" className="ar-show" onClick={() => onTarget(top.site.id)}>
              Use as target site
            </button>
            <button type="button" className="ws-toggle" onClick={() => onShow(top.startMs, dur, top.site.id)}>
              Show on the Moon
            </button>
          </div>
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
                      {VERDICT[p.reading.outcome]}. Sun {p0(p.reading.sunPct.cautious)}, Earth {p0(p.reading.earthPct.cautious)} (cautious).
                    </span>
                    <span className="ar-mini" aria-hidden="true">
                      <span className="ar-mini__bar" data-tone="sun" style={{ width: p0(p.reading.sunPct.cautious) }} />
                      <span className="ar-mini__bar" data-tone="earth" style={{ width: p0(p.reading.earthPct.cautious) }} />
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
        <ul>
          <li>{plan.maxSlopeDeg === null ? 'Surface slope: no slope data yet.' : `Your ${plan.maxSlopeDeg} degree slope limit: recorded, but there is no slope data to check it against.`}</li>
          <li>Landing hazards (boulders, small craters): no hazard map is used.</li>
          <li>Whether a radio link would actually close: only geometric line of sight to Earth is checked.</li>
          {plan.goal === 'resources' && <li>Water ice and permanently shadowed regions: not part of this tool yet.</li>}
          {plan.goal === 'science' && <li>Geology and science value of the site: not scored.</li>}
          {plan.vehicle === 'crewed' && <li>Crew safety and vehicle limits: this tool is not a landing-safety assessment.</li>}
          <li>Solar mast height ({plan.mastM} m): recorded only. The horizon files assume a 2 m lander.</li>
        </ul>
      </details>
      <details className="ar-more">
        <summary>How we ranked</summary>
        <p>
          Confirmed first, then Possible, then Fail. Inside a group, a weighted share of the stay: Sun above terrain horizon {Math.round(ws * 100)}%, line of sight to Earth {Math.round(we * 100)}%, both together {Math.round(wb * 100)}%. These weights are our assumption.
        </p>
        <p>Sun above terrain horizon and line of sight to Earth are geometric. They are not a power figure, a radio link or a landing-safety assessment.</p>
      </details>
    </div>
  );
}
