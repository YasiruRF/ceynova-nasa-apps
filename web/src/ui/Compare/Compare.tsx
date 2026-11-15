import { useId, useMemo, useState } from 'react';
import type { ClockStore } from '../../core/clock';
import { formatDuration, formatPercent } from '../../core/format';
import {
  coverageMessage, differenceChips, fidelityWarning, shiftStart, withSite, type ScenarioChange,
} from '../../core/scenario';
import type { LanderClass, Scenario, Site } from '../../core/types';
import type { PlannerState } from '../../core/planner';
import { requestFailure } from '../../data/science';
import { ScienceRetry } from '../ScienceRetry';
import { useScience } from '../../data/scienceClient';
import { Chip, MockBadge, SourceTag } from '../components';
import { Help } from '../Learn/Learn';
import { DelayExplorer } from '../DelayExplorer/DelayExplorer';
import { TIER_LABEL, formatUtc } from '../MoonView/labels';
import { smoothly } from '../smooth';
import { constraintRows } from './constraintRows';
import { DEFAULT_COMPARE_DURATION_MS, limitsToConstraints, resolvePair } from './compareSites';
import { ElapsedStrip } from './ElapsedStrip';
import '../workspace.css';
import './Compare.css';

const MAX_SHIFT_DAYS = 365;

export interface CompareProps {
  landerClass?: LanderClass;
  /** B starts this many days after A (set when a launch window is loaded from the planner). */
  initialShift?: number;
  clock: ClockStore;
  /** Every site that can be chosen, custom point included. */
  sites: Site[];
  /** The site selected on the Moon. It pre-fills scenario A until the user picks another. */
  siteA: Site | null;
  /** Both scenarios start here (the start of the clock window), unless B shifts the start date. */
  startMs: number;
  /** The user's window length. */
  durationMs?: number;
  /** The user's own planner limits. Pass or fail is judged against these only; without them Compare shows the numbers alone. */
  limits?: Pick<PlannerState, 'minSunPct' | 'maxDarknessHrs'>;
  /** True while the intervals and metrics come from the mock science layer (T3.0). */
  mock: boolean;
}

/**
 * Compare view (T3.7, Part 8). B is A with ONE thing changed, the site or the start date. The two are drawn
 * on one elapsed-time axis, followed by difference sentences filled from computed values, a fidelity
 * warning when the tiers differ, and a pass or fail per constraint judged at the cautious end.
 */
type Res = NonNullable<ReturnType<ReturnType<typeof useScience>['scenario']>>;

/** One visible A/B table: the model badge sits on each column header and the better value in a row is marked. No overall winner. */
function AbTable({ ra, rb }: { ra: Res; rb: Res }) {
  const num = (r: Res, k: 'sun' | 'dark' | 'earth' | 'out' | 'both'): number | null => {
    const m = r.metrics;
    if (k === 'sun') return m.sun.status === 'complete' ? m.sun.values.visibleFraction.cautious : null;
    if (k === 'dark') return m.sun.status === 'complete' ? m.sun.values.longestOutageMs.cautious : null;
    if (k === 'earth') return m.earth.status === 'complete' ? m.earth.values.visibleFraction.cautious : null;
    if (k === 'out') return m.earth.status === 'complete' ? m.earth.values.longestOutageMs.cautious : null;
    return m.combined.status === 'complete' ? m.combined.values.bothVisibleFraction.cautious : null;
  };
  const rows: Array<['sun' | 'dark' | 'earth' | 'out' | 'both', string, 'pct' | 'dur', string]> = [
    ['sun', 'Sun above terrain horizon', 'pct', 'more Sun'],
    ['dark', 'Longest time without Sun', 'dur', 'shorter gap'],
    ['earth', 'Line of sight to Earth', 'pct', 'more Earth'],
    ['out', 'Longest time without Earth', 'dur', 'shorter gap'],
    ['both', 'Both Sun and Earth visible', 'pct', 'more of both'],
  ];
  const fmt = (v: number | null, kind: 'pct' | 'dur') => (v === null ? '—' : kind === 'pct' ? formatPercent(v) : formatDuration(v));
  /** A bar for share-of-window rows, so the two sites can be read at a glance. */
  const bar = (v: number | null, kind: 'pct' | 'dur', who: 'a' | 'b') =>
    kind === 'pct' && v !== null ? (
      <span className="cmp-bar" aria-hidden="true"><i data-who={who} style={{ width: `${Math.max(0, Math.min(1, v)) * 100}%` }} /></span>
    ) : null;
  return (
    <div className="cmp-table-wrap">
      <table className="cmp-table">
        <caption className="cmp-sr">Cautious values, A and B</caption>
        <thead>
          <tr>
            <th scope="col">Metric</th>
            <th scope="col">A <span className="cmp-badge">{TIER_LABEL[ra.tier]}</span></th>
            <th scope="col">B <span className="cmp-badge">{TIER_LABEL[rb.tier]}</span></th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([k, label, kind, better]) => {
            const x = num(ra, k), y = num(rb, k);
            const win = x === null || y === null || x === y ? null : (kind === 'pct' ? x > y : x < y) ? 'a' : 'b';
            return (
              <tr key={k}>
                <th scope="row">{label}</th>
                <td>{fmt(x, kind)}{win === 'a' && <em className="cmp-better"> · {better}</em>}{bar(x, kind, 'a')}</td>
                <td>{fmt(y, kind)}{win === 'b' && <em className="cmp-better"> · {better}</em>}{bar(y, kind, 'b')}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function Compare({ landerClass = 'medium', clock, sites, siteA: moonSite, startMs, mock, initialShift, durationMs, limits }: CompareProps) {
  const uid = useId();
  // Comparing two sites is the main use; "same site, other date" is the second mode.
  const [mode, setMode] = useState<'site' | 'start'>(sites.length > 1 ? 'site' : 'start');
  const [siteAId, setSiteAId] = useState<string | null>(null);
  const [siteBId, setSiteBId] = useState<string | null>(null);
  const [shift, setShift] = useState(initialShift ?? 7);

  const { a: siteA, b: siteB } = resolvePair(sites, siteAId, siteBId, moonSite);
  const windowMs = durationMs ?? DEFAULT_COMPARE_DURATION_MS;
  const constraints = limitsToConstraints(limits);

  const science = useScience();
  const version = science.version();
  const view = useMemo(() => {
    if (!siteA) return null;
    const a: Scenario = { siteId: siteA.id, landerClass, startMs, durationMs: windowMs };
    const b = mode === 'site' ? (siteB ? withSite(a, siteB.id) : a) : shiftStart(a, shift);
    let tierB = mode === 'site' && siteB ? siteB.tier : siteA.tier;
    const coverage = coverageMessage(a) ?? coverageMessage(b);
    if (coverage) return { coverage, a, b, tierB };
    const ra = science.scenario(a);
    const rb = science.scenario(b);
    if (!ra || !rb) return { coverage: null, a, b, tierB, computing: true as const,
      error: requestFailure(science, a) ?? requestFailure(science, b) };
    tierB = rb.tier;
    const change: ScenarioChange =
      mode === 'site' ? { kind: 'site', fromName: siteA.name, toName: siteB?.name ?? siteA.name } : { kind: 'start', shiftDays: shift };
    const toScenarioMetrics = (m: typeof ra.metrics) => ({
      windowMs: m.windowMs,
      sun: {
        visibleFraction: m.sun.status === 'complete' ? m.sun.values.visibleFraction : { cautious: 0, optimistic: 0 },
        longestOutageMs: m.sun.status === 'complete' ? m.sun.values.longestOutageMs : { cautious: 0, optimistic: 0 },
      },
      earth: {
        visibleFraction: m.earth.status === 'complete' ? m.earth.values.visibleFraction : { cautious: 0, optimistic: 0 },
        longestOutageMs: m.earth.status === 'complete' ? m.earth.values.longestOutageMs : { cautious: 0, optimistic: 0 },
      },
      bothFraction: m.combined.status === 'complete' ? m.combined.values.bothVisibleFraction : { cautious: 0, optimistic: 0 },
    });
    const complete = ra.metrics.sun.status === 'complete' && ra.metrics.earth.status === 'complete' && ra.metrics.combined.status === 'complete'
      && rb.metrics.sun.status === 'complete' && rb.metrics.earth.status === 'complete' && rb.metrics.combined.status === 'complete';
    return {
      coverage: null, a, b, tierB, ra, rb,
      chips: complete ? differenceChips(change, toScenarioMetrics(ra.metrics), toScenarioMetrics(rb.metrics)) : ['Incomplete coverage for one or both scenarios.'],
      rows: constraints ? constraintRows({ constraints }, ra, rb) : [],
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `version` changes when a result arrives
  }, [siteA, siteB, mode, shift, startMs, windowMs, constraints?.minSunFraction, constraints?.maxDarknessMs, science, version, landerClass]);

  if (!siteA) return <p className="ws-empty">No sites to compare yet.</p>;

  const tierA = view && 'ra' in view && view.ra ? view.ra.tier : siteA.tier;
  const warn = view ? fidelityWarning(tierA, view.tierB) : null;

  return (
    <div className="ws-stack cmp">
      <div className="ws-row">
        <SourceTag source="derived" />
        <Help id="small-shifts" />
        {mock && <MockBadge />}
      </div>

      <section className="cmp-sec" aria-label="Scenario A">
        <h3 className="ws-h">Scenario A</h3>
        <div className="ws-field">
          <label className="ws-label" htmlFor={`${uid}-a`}>Site for A</label>
          <select
            id={`${uid}-a`}
            className="ws-input cmp-select"
            value={siteA.id}
            onChange={(e) => {
              const id = e.target.value;
              smoothly(() => setSiteAId(id));
            }}
          >
            {sites.map((s) => (
              <option key={s.id} value={s.id}>{s.name} ({TIER_LABEL[s.tier]})</option>
            ))}
          </select>
        </div>
        <div className="ws-row">
          <strong className="cmp-name">{siteA.name}</strong>
          <Chip>{TIER_LABEL[tierA]}</Chip>
        </div>
        <p className="ws-summary">Starts {formatUtc(startMs)}, {formatDuration(windowMs)} window.</p>
      </section>

      <section className="cmp-sec" aria-label="Scenario B">
        <h3 className="ws-h">Scenario B</h3>
        <div className="cmp-seg" role="radiogroup" aria-label="What B compares">
          {(['site', 'start'] as const).map((m) => (
            <button key={m} type="button" role="radio" aria-checked={mode === m} className="cmp-seg__btn" onClick={() => smoothly(() => setMode(m))}>
              {m === 'site' ? 'Another site' : 'Same site, other date'}
            </button>
          ))}
        </div>
        {mode === 'start' ? (
          <>
          <DelayExplorer landerClass={landerClass} site={siteA} startMs={startMs} durationMs={windowMs} shiftDays={shift} onShift={setShift} />
          <div className="ws-field">
            <label className="ws-label" htmlFor={`${uid}-shift`}>
              Shift B by days (negative starts earlier)
            </label>
            <div className="ws-row">
              <button type="button" className="ws-btn ws-btn--quiet" aria-label="One day earlier" onClick={() => setShift((s) => Math.max(-MAX_SHIFT_DAYS, s - 1))}>
                -1
              </button>
              <input
                id={`${uid}-shift`}
                className="ws-input cmp-num"
                type="number"
                inputMode="numeric"
                step={1}
                min={-MAX_SHIFT_DAYS}
                max={MAX_SHIFT_DAYS}
                value={shift}
                aria-invalid={Boolean(view?.coverage)}
                aria-describedby={view?.coverage ? `${uid}-cov` : undefined}
                onChange={(e) => {
                  const n = Math.round(Number(e.target.value));
                  if (Number.isFinite(n)) setShift(Math.max(-MAX_SHIFT_DAYS, Math.min(MAX_SHIFT_DAYS, n)));
                }}
              />
              <button type="button" className="ws-btn ws-btn--quiet" aria-label="One day later" onClick={() => setShift((s) => Math.min(MAX_SHIFT_DAYS, s + 1))}>
                +1
              </button>
            </div>
          </div>
          </>
        ) : (
          <div className="ws-field">
            <label className="ws-label" htmlFor={`${uid}-site`}>
              Site for B
            </label>
            <select
              id={`${uid}-site`}
              className="ws-input cmp-select"
              value={siteB?.id ?? ''}
              onChange={(e) => {
                const id = e.target.value;
                smoothly(() => setSiteBId(id));
              }}
            >
              {sites
                .filter((s) => s.id !== siteA.id)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({TIER_LABEL[s.tier]})
                  </option>
                ))}
            </select>
          </div>
        )}
        {view?.coverage && (
          <p id={`${uid}-cov`} className="ws-note" data-tone="warn" role="alert">
            {view.coverage}
          </p>
        )}
      </section>

      {warn && (
        <p className="ws-note" data-tone="warn" role="status">
          {warn}
        </p>
      )}

      {view && 'error' in view && view.error && <><ScienceRetry science={science} scenario={view.a} /><ScienceRetry science={science} scenario={view.b} /></>}
      {view && 'computing' in view && !view.error && <p className="ws-summary" role="status">Computing intervals for both scenarios…</p>}
      {view && view.coverage === null && 'ra' in view && view.ra && (
        <>
          <section className="cmp-sec" aria-label="Aligned timelines">
            <h3 className="ws-h">Aligned by elapsed time</h3>
            <ElapsedStrip clock={clock} label={`A · ${formatUtc(view.a.startMs)}`} result={view.ra} cursorStartMs={view.a.startMs} />
            <ElapsedStrip clock={clock} label={`B · ${formatUtc(view.b.startMs)}`} result={view.rb} cursorStartMs={view.b.startMs} />
            <ul className="cmp-legend">
              <li>
                <span className="cn-swatch cn-swatch--clear" /> Clear
              </li>
              <li>
                <span className="cn-swatch cn-hatch" /> Marginal
              </li>
              <li>
                <span className="cn-swatch cn-swatch--blocked" /> Blocked
              </li>
            </ul>
            <p className="ws-summary">
              Cautious share of the window, Sun above terrain horizon: A{' '}
              {view.ra.metrics.sun.status === 'complete' ? formatPercent(view.ra.metrics.sun.values.visibleFraction.cautious) : 'incomplete'}, B{' '}
              {view.rb.metrics.sun.status === 'complete' ? formatPercent(view.rb.metrics.sun.values.visibleFraction.cautious) : 'incomplete'}. Both start at T+0.
            </p>
          </section>

          <section className="cmp-sec" aria-label="Differences">
            <h3 className="ws-h">Differences</h3>
            <ul className="cmp-chips">
              {view.chips.map((c) => (
                <li key={c} className="cmp-chip">
                  {c}
                </li>
              ))}
            </ul>
            <AbTable ra={view.ra} rb={view.rb} />
          </section>

          {view.rows.length > 0 && (
          <section className="cmp-sec" aria-label="Constraints">
            <h3 className="ws-h">Your limits, judged at the cautious end</h3>
            <div className="cmp-cons">
              {view.rows.map((r) => (
                <div key={r.key} className="cmp-con">
                  <p className="cmp-con__label">
                    {r.label} <span className="cmp-con__limit">{r.limit}</span>
                  </p>
                  {(['a', 'b'] as const).map((k) => (
                    <p key={k} className="cmp-con__res" data-pass={r[k].pass}>
                      <span className="cmp-con__who">{k.toUpperCase()}</span>
                      <span className="cmp-con__mark" aria-hidden="true" />
                      <strong>{r[k].pass ? 'Pass' : 'Fail'}</strong>
                      <span className="cmp-con__val">
                        {r[k].value}, {r[k].margin}
                      </span>
                    </p>
                  ))}
                </div>
              ))}
            </div>
          </section>
          )}
        </>
      )}
    </div>
  );
}
