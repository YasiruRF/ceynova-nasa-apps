import { useId } from 'react';
import { DEFAULT_REQUIREMENTS, MAX_SCENARIOS, durationMs, hasRequirements, newId, plannerSummary, scoreScenario, type PlannerScenario, type Requirements } from '../../core/missionPlanner';
import { formatDuration, formatPercent } from '../../core/format';
import { coverageMessage } from '../../core/scenario';
import type { ConstraintCheck } from '../../core/scoringTypes';
import type { Site } from '../../core/types';
import { useScience } from '../../data/scienceClient';
import { SourceTag } from '../components';
import { metricsSummary } from '../MetricCards/format';
import { TIER_LABEL } from '../MoonView/labels';
import { smoothly } from '../smooth';
import '../workspace.css';
import './MissionPlanner.css';

export interface PlannerState {
  req: Requirements;
  scenarios: PlannerScenario[];
  next: number;
}

export const initialPlanner = (siteId: string, startMs: number): PlannerState => ({
  req: DEFAULT_REQUIREMENTS,
  scenarios: [{ id: newId(1), siteId, startMs }],
  next: 2,
});

const CHECK_LABEL: Record<ConstraintCheck['key'], string> = {
  minSunFraction: 'Sun above terrain horizon, share of window',
  minBothFraction: 'Both Sun and Earth visible, share of window',
  maxDarknessMs: 'Longest stretch with the Sun below terrain horizon',
  maxEarthBlackoutMs: 'Longest stretch without line of sight to Earth',
};
const fmt = (c: ConstraintCheck, v: number) => (c.unit === 'fraction' ? formatPercent(v) : formatDuration(v));
const dateValue = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const OUTCOME_TEXT = { Confirmed: 'Meets requirements', Possible: 'Possibly meets', Fail: 'Does not meet' } as const;

export interface MissionPlannerProps {
  sites: Site[];
  state: PlannerState;
  onState: (s: PlannerState) => void;
}

/**
 * Mission planner: the user states their own requirements, adds scenarios (a site and a start date),
 * and sees which ones meet them. Scores come from core/scoring.ts on the same metrics as everywhere else.
 */
export function MissionPlanner({ sites, state, onState }: MissionPlannerProps) {
  const uid = useId();
  const science = useScience();
  science.version(); // subscribe: re-render when a result arrives
  const { req, scenarios } = state;
  const required = hasRequirements(req);
  const set = (patch: Partial<Requirements>) => onState({ ...state, req: { ...req, ...patch } });
  const edit = (id: string, patch: Partial<PlannerScenario>) =>
    onState({ ...state, scenarios: scenarios.map((s) => (s.id === id ? { ...s, ...patch } : s)) });
  const add = (from: PlannerScenario, patch: Partial<PlannerScenario> = {}) =>
    smoothly(() => onState({ ...state, scenarios: [...scenarios, { ...from, ...patch, id: newId(state.next) }], next: state.next + 1 }));
  const remove = (id: string) => smoothly(() => onState({ ...state, scenarios: scenarios.filter((s) => s.id !== id) }));

  const num = (label: string, key: keyof Omit<Requirements, 'durationDays'>, unit: string, help: string) => (
    <label className="mp-field">
      <span className="mp-field__label">{label}</span>
      <span className="mp-field__row">
        <input
          className="mp-input"
          type="number"
          min={0}
          inputMode="decimal"
          placeholder="Not required"
          value={req[key] ?? ''}
          aria-describedby={`${uid}-${key}`}
          onChange={(e) => set({ [key]: e.target.value === '' ? null : Number(e.target.value) })}
        />
        <span className="mp-unit">{unit}</span>
      </span>
      <span className="mp-help" id={`${uid}-${key}`}>{help}</span>
    </label>
  );

  const rows = scenarios.map((sc) => {
    const site = sites.find((s) => s.id === sc.siteId) ?? null;
    const scenario = { siteId: sc.siteId, landerClass: 'medium' as const, startMs: sc.startMs, durationMs: durationMs(req) };
    const coverage = coverageMessage(scenario);
    const result = coverage ? null : science.scenario(scenario);
    const evaluation = result ? scoreScenario(req, result.metrics) : null;
    const sunFraction = result && result.metrics.sun.status === 'complete' ? result.metrics.sun.values.visibleFraction.cautious : null;
    return { sc, site, coverage, result, evaluation, sunFraction };
  });
  const summary = plannerSummary(
    rows.map((r) => ({ name: `${r.site?.name ?? r.sc.siteId} (${dateValue(r.sc.startMs)})`, outcome: r.evaluation?.outcome ?? null, sunFraction: r.sunFraction })),
    required,
  );

  return (
    <div className="ws-stack mp">
      <div className="ws-row">
        <SourceTag source="derived" />
        <SourceTag source="assumption" />
      </div>
      <p className="mp-lead">
        Set what your mission needs, add sites and dates, and see which combinations meet it. The requirements are yours, not NASA limits.
      </p>

      <fieldset className="mp-req">
        <legend className="ws-h">Your requirements</legend>
        <label className="mp-field">
          <span className="mp-field__label">Mission length</span>
          <span className="mp-field__row">
            <input
              className="mp-input"
              type="number"
              min={1}
              max={29.5}
              step={0.5}
              value={req.durationDays}
              onChange={(e) => set({ durationDays: Number(e.target.value) || 1 })}
            />
            <span className="mp-unit">days</span>
          </span>
        </label>
        {num('Sun above terrain horizon at least', 'minSunPct', '% of the window', 'Share of the mission with the Sun above the terrain horizon.')}
        {num('Both Sun and Earth visible at least', 'minBothPct', '% of the window', 'Share with the Sun above terrain horizon and line of sight to Earth together.')}
        {num('Longest dark stretch at most', 'maxDarknessHours', 'hours', 'Longest unbroken time with the Sun below the terrain horizon.')}
        {num('Longest Earth blackout at most', 'maxEarthBlackoutHours', 'hours', 'Longest unbroken time without line of sight to Earth.')}
      </fieldset>

      <section aria-label="Scenarios" className="ws-stack">
        <h3 className="ws-h">Scenarios</h3>
        {rows.map(({ sc, site, coverage, result, evaluation }, i) => (
          <article key={sc.id} className="mp-card" aria-label={`Scenario ${i + 1}`}>
            <header className="mp-card__head">
              <span className="mp-card__n">Scenario {i + 1}</span>
              <span className="mp-card__tools">
                <button type="button" className="ws-toggle" disabled={scenarios.length >= MAX_SCENARIOS} onClick={() => add(sc)}>
                  Duplicate
                </button>
                <button type="button" className="ws-toggle" disabled={scenarios.length <= 1} onClick={() => remove(sc.id)}>
                  Remove
                </button>
              </span>
            </header>
            <div className="mp-pick">
              <label className="mp-field">
                <span className="mp-field__label">Site</span>
                <select className="mp-input" value={sc.siteId} onChange={(e) => edit(sc.id, { siteId: e.target.value })}>
                  {sites.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="mp-field">
                <span className="mp-field__label">Window starts (UTC)</span>
                <input
                  className="mp-input"
                  type="date"
                  min="1969-01-01"
                  max="2040-11-30"
                  value={dateValue(sc.startMs)}
                  onChange={(e) => {
                    const ms = Date.parse(`${e.target.value}T00:00:00Z`);
                    if (Number.isFinite(ms)) edit(sc.id, { startMs: ms });
                  }}
                />
              </label>
            </div>

            {coverage && <p className="mp-warn" role="status">{coverage}</p>}
            {!coverage && !result && <p className="ws-summary" role="status">Computing intervals…</p>}
            {result && (
              <>
                <p className="mp-tier">{TIER_LABEL[result.tier]}{result.tier === 'geometric' ? ' (flat horizon: may be optimistic)' : ''}</p>
                {evaluation && evaluation.outcome && (
                  <p className="mp-outcome" data-outcome={evaluation.outcome}>
                    <span aria-hidden="true" className="mp-outcome__mark" />
                    {OUTCOME_TEXT[evaluation.outcome]}
                  </p>
                )}
                {evaluation && evaluation.status === 'incomplete' && <p className="mp-warn" role="status">Ephemeris coverage is incomplete for this window, so it cannot be scored.</p>}
                {evaluation && (
                  <ul className="mp-checks">
                    {evaluation.checks.map((c) => (
                      <li key={c.key}>
                        <span>{CHECK_LABEL[c.key]}</span>
                        <span className="mp-checks__v">
                          {c.status === 'complete'
                            ? `${c.comparison === 'minimum' ? 'needs ≥' : 'needs ≤'} ${fmt(c, c.limit)}; got ${fmt(c, c.value.cautious)} cautious, ${fmt(c, c.value.optimistic)} optimistic, ${c.pass.cautious ? 'met' : c.pass.optimistic ? 'met only optimistically' : 'not met'}`
                            : 'not available'}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                {!evaluation && <p className="ws-summary">{metricsSummary(result.metrics)}</p>}
              </>
            )}
            {!site && <p className="mp-warn">This site is no longer in the catalogue.</p>}
          </article>
        ))}
        <button
          type="button"
          className="ef-next"
          disabled={scenarios.length >= MAX_SCENARIOS}
          onClick={() => add(scenarios[scenarios.length - 1] ?? { id: '', siteId: sites[0]?.id ?? '', startMs: Date.now() })}
        >
          {scenarios.length >= MAX_SCENARIOS ? `Up to ${MAX_SCENARIOS} scenarios` : 'Add scenario'}
        </button>
      </section>

      {summary.length > 0 && (
        <section aria-label="Summary" className="mp-summary">
          <h3 className="ws-h">Summary</h3>
          {summary.map((l) => (
            <p key={l} className="ws-summary">{l}</p>
          ))}
        </section>
      )}
      <p className="ef-caveat">
        Confirmed means met even on the cautious reading; possible means met only on the optimistic reading. Sun and Earth visibility are geometric.
        They are not a power figure, a communications link or a landing-safety assessment.
      </p>
    </div>
  );
}
