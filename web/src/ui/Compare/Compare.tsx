import { useId, useMemo, useState } from 'react';
import type { ClockStore } from '../../core/clock';
import { formatDuration, formatPercent } from '../../core/format';
import {
  coverageMessage, differenceChips, fidelityWarning, shiftStart, withSite, type ScenarioChange,
} from '../../core/scenario';
import type { Scenario, Site } from '../../core/types';
import { EXAMPLE_PROFILES } from '../../core/scoring';
import { useScience } from '../../data/scienceClient';
import { Chip, MockBadge, SourceTag } from '../components';
import { DataTable } from '../DataTable';
import { Help } from '../Learn/Learn';
import { DelayExplorer } from '../DelayExplorer/DelayExplorer';
import { TIER_LABEL, formatUtc } from '../MoonView/labels';
import { smoothly } from '../smooth';
import { constraintRows } from './constraintRows';
import { ElapsedStrip } from './ElapsedStrip';
import '../workspace.css';
import './Compare.css';

const MAX_SHIFT_DAYS = 365;

export interface CompareProps {
  clock: ClockStore;
  /** Every site that can be chosen, custom point included. */
  sites: Site[];
  /** Scenario A's site: the one selected on the Moon. */
  siteA: Site | null;
  /** Scenario A starts here (the start of the clock window). */
  startMs: number;
  /** True while the intervals and metrics come from the mock science layer (T3.0). */
  mock: boolean;
}

/**
 * Compare view (T3.7, Part 8). B is A with ONE thing changed, the site or the start date. The two are drawn
 * on one elapsed-time axis, followed by difference sentences filled from computed values, a fidelity
 * warning when the tiers differ, and a pass or fail per constraint judged at the cautious end.
 */
export function Compare({ clock, sites, siteA, startMs, mock }: CompareProps) {
  const uid = useId();
  const [mode, setMode] = useState<'site' | 'start'>('start');
  const [siteBId, setSiteBId] = useState<string | null>(null);
  const [shift, setShift] = useState(7);
  const [profileId, setProfileId] = useState(EXAMPLE_PROFILES[1].id);

  const profile = EXAMPLE_PROFILES.find((p) => p.id === profileId) ?? EXAMPLE_PROFILES[0];
  const siteB = sites.find((s) => s.id === siteBId) ?? sites.find((s) => s.id !== siteA?.id) ?? null;

  const science = useScience();
  const version = science.version();
  const view = useMemo(() => {
    if (!siteA) return null;
    const a: Scenario = { siteId: siteA.id, landerClass: 'medium', startMs, durationMs: profile.durationMs };
    const b = mode === 'site' ? (siteB ? withSite(a, siteB.id) : a) : shiftStart(a, shift);
    let tierB = mode === 'site' && siteB ? siteB.tier : siteA.tier;
    const coverage = coverageMessage(a) ?? coverageMessage(b);
    if (coverage) return { coverage, a, b, tierB };
    const ra = science.scenario(a);
    const rb = science.scenario(b);
    if (!ra || !rb) return { coverage: null, a, b, tierB, computing: true as const };
    tierB = rb.tier;
    const change: ScenarioChange =
      mode === 'site' ? { kind: 'site', fromName: siteA.name, toName: siteB?.name ?? siteA.name } : { kind: 'start', shiftDays: shift };
    return { coverage: null, a, b, tierB, ra, rb, chips: differenceChips(change, ra.metrics, rb.metrics), rows: constraintRows(profile, ra, rb) };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `version` changes when a result arrives
  }, [siteA, siteB, mode, shift, startMs, profile, science, version]);

  if (!siteA) return <p className="ws-empty">Select a site on the Moon to make it scenario A, then compare it.</p>;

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
        <div className="ws-row">
          <strong className="cmp-name">{siteA.name}</strong>
          <Chip>{TIER_LABEL[tierA]}</Chip>
        </div>
        <p className="ws-summary">Starts {formatUtc(startMs)}. Window length follows the profile below.</p>
      </section>

      <section className="cmp-sec" aria-label="Scenario B">
        <h3 className="ws-h">Scenario B: change one thing</h3>
        <div className="cmp-seg" role="radiogroup" aria-label="What changes in B">
          {(['start', 'site'] as const).map((m) => (
            <button key={m} type="button" role="radio" aria-checked={mode === m} className="cmp-seg__btn" onClick={() => smoothly(() => setMode(m))}>
              {m === 'start' ? 'Start date' : 'Site'}
            </button>
          ))}
        </div>
        {mode === 'start' ? (
          <>
          <DelayExplorer site={siteA} startMs={startMs} durationMs={profile.durationMs} shiftDays={shift} onShift={setShift} />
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
            <select id={`${uid}-site`} className="ws-input cmp-select" value={siteB?.id ?? ''} onChange={(e) => smoothly(() => setSiteBId(e.target.value))}>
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

      <div className="ws-field">
        <label className="ws-label" htmlFor={`${uid}-profile`}>
          Window length and constraints
        </label>
        <select id={`${uid}-profile`} className="ws-input cmp-select" value={profileId} onChange={(e) => smoothly(() => setProfileId(e.target.value))}>
          {EXAMPLE_PROFILES.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}, {formatDuration(p.durationMs)} (example profile)
            </option>
          ))}
        </select>
        <p className="ws-summary">
          <SourceTag source="assumption" /> Example profile with arbitrary starting values, not a mission requirement.
        </p>
      </div>

      {warn && (
        <p className="ws-note" data-tone="warn" role="status">
          {warn}
        </p>
      )}

      {view && 'computing' in view && <p className="ws-summary" role="status">Computing intervals for both scenarios…</p>}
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
              Cautious share of the window, Sun above terrain horizon: A {formatPercent(view.ra.metrics.sun.visibleFraction.cautious)}, B{' '}
              {formatPercent(view.rb.metrics.sun.visibleFraction.cautious)}. Both start at T+0.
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
            <DataTable
              caption="Cautious values behind the sentences"
              label="Show the numbers"
              columns={['Metric', 'A', 'B']}
              rows={[
                ['Sun above terrain horizon', formatPercent(view.ra.metrics.sun.visibleFraction.cautious), formatPercent(view.rb.metrics.sun.visibleFraction.cautious)],
                ['Longest darkness', formatDuration(view.ra.metrics.sun.longestOutageMs.cautious), formatDuration(view.rb.metrics.sun.longestOutageMs.cautious)],
                ['Line of sight to Earth', formatPercent(view.ra.metrics.earth.visibleFraction.cautious), formatPercent(view.rb.metrics.earth.visibleFraction.cautious)],
                ['Longest Earth blackout', formatDuration(view.ra.metrics.earth.longestOutageMs.cautious), formatDuration(view.rb.metrics.earth.longestOutageMs.cautious)],
                ['Both Sun and Earth visible', formatPercent(view.ra.metrics.bothFraction.cautious), formatPercent(view.rb.metrics.bothFraction.cautious)],
              ]}
            />
          </section>

          <section className="cmp-sec" aria-label="Constraints">
            <h3 className="ws-h">Constraints, judged at the cautious end</h3>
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
        </>
      )}
    </div>
  );
}
