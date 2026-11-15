import type { SummaryData } from './MissionSummary';
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import type { ClockStore } from '../../core/clock';
import { EPHEMERIS_COVERAGE_YEARS } from '../../core/config';
import {
  GEOMETRIC_WARNING, PRESETS, applyPreset, buildOpsSchedule, classify, durationMs, earthChecked, edit, findTopLaunchWindows, formatMissionBrief,
  formatTime, readMetrics, type PlannerState, type PresetId, type Zone,
} from '../../core/planner';
import { delayExplorer } from '../../core/scoring';
import { coverageMessage } from '../../core/scenario';
import type { LanderClass, Site } from '../../core/types';
import { requestFailure } from '../../data/science';
import { ScienceRetry } from '../ScienceRetry';
import { useScience } from '../../data/scienceClient';
import { SourceTag } from '../components';
import { DataTable } from '../DataTable';
import { TIER_LABEL } from '../MoonView/labels';
import { FlightPath } from './FlightPath';
import { OpsScheduleBar } from './OpsScheduleBar';
import { PRIORITY, REGION, WHY, type Opt } from './options';
import { RegionSketch } from './graphics';
import { usePicks } from './usePicks';
import { WindowHeatmap } from './WindowHeatmap';
import '../workspace.css';
import './MissionPlanner.css';

const DAY_MS = 86_400_000;
const STEPS = ['Spacecraft limits', 'Trade-offs and launch search', 'Surface operations', 'Flight and time path'] as const;
const f1 = (v: number) => (Math.round(v * 10) / 10).toString();
const p0 = (v: number) => `${Math.round(v)}%`;

function Seg<T extends string | number>({ legend, why, options, value, onChange }: { legend: string; why?: string; options: Opt<T>[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="mp-q" role="radiogroup" aria-label={legend}>
      <p className="mp-q__legend">{legend}</p>
      {why && <p className="mp-q__why">{why}</p>}
      <div className="mp-seg">
        {options.map((o) => (
          <button key={String(o.value)} type="button" role="radio" aria-checked={o.value === value} className="mp-seg__btn" title={o.hint} onClick={() => onChange(o.value)}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function Slider({ label, unit, min, max, step, value, onChange, note }: { label: string; unit: string; min: number; max: number; step: number; value: number; onChange: (v: number) => void; note?: string }) {
  const id = useId();
  return (
    <div className="mp-q">
      <label className="mp-q__legend" htmlFor={id}>{label}</label>
      <div className="mp-slider">
        <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
        <output className="mp-slider__v" htmlFor={id}>{value} {unit}</output>
        <SourceTag source="assumption" />
      </div>
      {note && <p className="mp-q__why">{note}</p>}
    </div>
  );
}

export interface MissionPlannerProps {
  landerClass?: LanderClass;
  plan: PlannerState;
  onPlan: (p: PlannerState) => void;
  sites: Site[];
  clock: ClockStore;
  /** The site picker (with custom coordinates), shown when the user changes the target site. */
  sitePanel: ReactNode;
  /** Jumps the clock to the window, loads it into Compare as scenario B, and keeps the site. */
  onLoadWindow: (startMs: number, siteId: string) => void;
  /** Start of the window now on the clock. */
  loadedStartMs: number;
  /** A shareable link to the current plan. */
  permalink: () => string;
  /** Pushes the data the mission summary panel draws, and opens that panel. */
  onSummaryData?: (d: SummaryData | null) => void;
  onReview?: () => void;
}

/**
 * Mission planner in three steps: spacecraft limits (your assumptions), trade-offs with a year-long launch
 * search, and the surface operations schedule with a copyable brief. Limits are never NASA values; outcomes
 * are cautious-first (Confirmed, Possible, Fail). All numbers come from the same science store as the rest of the app.
 */
const AVAILABLE_YEARS: number[] = EPHEMERIS_COVERAGE_YEARS.flatMap(({ first, last }) =>
  Array.from({ length: last - first + 1 }, (_, i) => first + i),
);
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const daysInUtcMonth = (year: number, monthIndex: number) => new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();

export function MissionPlanner({ landerClass = 'medium', plan, onPlan, sites, clock, sitePanel, onLoadWindow, loadedStartMs, permalink, onSummaryData, onReview }: MissionPlannerProps) {
  const [step, setStep] = useState(0);
  const [zone, setZone] = useState<Zone>('utc');
  const [changeSite, setChangeSite] = useState(false);
  const [copied, setCopied] = useState('');
  const [durationDraft, setDurationDraft] = useState(() => String(Math.round(plan.durationDays)));
  useEffect(() => {
    setDurationDraft(String(Math.round(plan.durationDays)));
  }, [plan.durationDays]);
  const science = useScience();
  const version = science.version();
  const picks = usePicks(plan, sites, landerClass);
  const set = (patch: Partial<PlannerState>) => onPlan({ ...plan, ...patch });
  const limit = (patch: Partial<PlannerState>) => onPlan(edit(plan, patch));

  const siteId = plan.siteId ?? picks.ranked[0]?.site.id ?? null;
  const site = sites.find((s) => s.id === siteId) ?? null;
  const dur = durationMs(plan);

  // One year of Sun intervals for the target site, computed once in the worker; every start date is an overlap query.
  const yearSc = siteId ? { siteId, landerClass, startMs: plan.startMs, durationMs: 364 * DAY_MS + dur } : null;
  const yearCoverage = yearSc ? coverageMessage(yearSc) : null;
  const year = yearSc && !yearCoverage ? science.scenario(yearSc, ['sun', 'earth']) : null;
  const yearError = yearSc ? requestFailure(science, yearSc, ['sun', 'earth']) : null;
  const points = useMemo(
    () => (year ? delayExplorer(year.sunResult, { candidateStarts: { startMs: plan.startMs, endMs: plan.startMs + 365 * DAY_MS }, durationMs: dur, stepMs: DAY_MS }).points : []),
    [year, plan.startMs, dur],
  );
  // Earth for every start day, from the same year of intervals, so the heatmap and slip buffer check Earth too.
  const earthPoints = useMemo(
    () => (year && earthChecked(plan) ? delayExplorer(year.earthResult, { candidateStarts: { startMs: plan.startMs, endMs: plan.startMs + 365 * DAY_MS }, durationMs: dur, stepMs: DAY_MS }).points : undefined),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only the Earth limit switches matter here
    [year, plan.startMs, dur, plan.comms, plan.minEarthPct],
  );
  const limits = { minSunPct: plan.minSunPct, maxDarknessHrs: plan.maxDarknessHrs, durationDays: plan.durationDays };
  const windows = useMemo(
    () =>
      siteId && points.length
        ? findTopLaunchWindows(points, { ...limits, minEarthPct: plan.minEarthPct, comms: plan.comms }, 3, (t) => {
            const r = science.scenario({ siteId, landerClass, startMs: t, durationMs: dur });
            return r ? readMetrics(r.metrics)?.earthPct : undefined;
          }, earthPoints)
        : [],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `version` changes when a result arrives
    [points, earthPoints, siteId, plan.minSunPct, plan.maxDarknessHrs, plan.minEarthPct, plan.comms, dur, science, version, landerClass],
  );
  const reading = (startMs: number) => {
    const r = siteId ? science.scenario({ siteId, landerClass, startMs, durationMs: dur }) : null;
    return r ? { r, reading: classify(plan, r.metrics) } : null;
  };

  const windowMs = plan.windowStartMs ?? windows[0]?.startEpochUtc ?? null;
  const opsRes = windowMs !== null ? reading(windowMs) : null;
  const schedule = opsRes && windowMs !== null ? buildOpsSchedule(opsRes.r.sun, opsRes.r.earth, windowMs, windowMs + dur, plan.maxDarknessHrs) : null;
  const loaded = windowMs !== null && loadedStartMs === windowMs;
  const tier = opsRes?.r.tier ?? site?.tier;

  const copyBrief = () => {
    if (!site || windowMs === null || !schedule || !opsRes?.reading) return;
    const md = formatMissionBrief(
      {
        req: plan, site: { name: site.name, latDeg: site.latDeg, lonDegEast: site.lonDegEast, tier: opsRes.r.tier, tierLabel: TIER_LABEL[opsRes.r.tier] },
        windowStartMs: windowMs, windowEndMs: windowMs + dur, slipBufferDays: windows.find((w) => w.startEpochUtc === windowMs)?.slipBufferDays ?? null, reading: opsRes.reading,
      },
      schedule,
      permalink(),
    );
    (navigator.clipboard?.writeText(md) ?? Promise.reject()).then(() => setCopied('Mission brief copied.'), () => setCopied('Copy was blocked by the browser. Select the schedule table and copy it instead.'));
  };

  // The summary panel's data. Pushed only when its inputs change, so the parent never loops on a fresh object.
  const slipDays = windows.find((w) => w.startEpochUtc === windowMs)?.slipBufferDays ?? null;
  const summary: SummaryData | null = site && windowMs !== null && opsRes
    ? {
        siteId: site.id, siteName: site.name, tierLabel: TIER_LABEL[opsRes.r.tier], geometric: opsRes.r.tier === 'geometric', startMs: windowMs, endMs: windowMs + dur,
        reading: opsRes.reading, sun: opsRes.r.sun, earth: opsRes.r.earth, both: opsRes.r.both, slipBufferDays: slipDays,
        transitDays: plan.transitDays, comms: plan.comms, earthChecked: earthChecked(plan), onCopyBrief: schedule && opsRes.reading ? copyBrief : undefined,
      }
    : null;
  const summaryKey = summary ? `${summary.siteName}|${summary.startMs}|${summary.endMs}|${opsRes?.reading?.outcome}|${slipDays}|${plan.transitDays}|${plan.comms}|${plan.minSunPct}|${plan.maxDarknessHrs}|${plan.minEarthPct}|${version}` : 'none';
  const summaryRef = useRef(summary);
  summaryRef.current = summary;
  useEffect(() => {
    onSummaryData?.(summaryRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- summaryKey stands for the summary's inputs
  }, [summaryKey]);

  return (
    <div className="ws-stack mp">
      <ol className="mp-steps" aria-label="Planner steps">
        {STEPS.map((s, i) => (
          <li key={s}>
            <button type="button" className="mp-step" aria-current={i === step ? 'step' : undefined} data-done={i < step} onClick={() => setStep(i)}>
              <span className="mp-step__n">{i + 1}</span>
              {s}
            </button>
          </li>
        ))}
      </ol>

      {step === 0 && (
        <>
          <section className="mp-sec" aria-label="About the mission">
            <h3 className="ws-h">About the mission</h3>
            <Seg legend="Where on the Moon" why={WHY.region} options={REGION} value={plan.region} onChange={(v) => set({ region: v })} />
            <RegionSketch region={plan.region} />
            <Seg legend="Sites with no terrain data" why={WHY.flat} options={[{ value: 'in', label: 'Include, flagged', hint: '' }, { value: 'out', label: 'Leave out', hint: '' }]} value={plan.includeFlat ? 'in' : 'out'} onChange={(v) => set({ includeFlat: v === 'in' })} />
            <Seg legend="If two sites are close, which matters more" why={WHY.priority} options={PRIORITY} value={plan.priority} onChange={(v) => set({ priority: v })} />
          </section>

          <section className="mp-sec" aria-label="Spacecraft limits">
            <h3 className="ws-h">Spacecraft requirements (fixed limits)</h3>
            <div className="mp-q">
              <label className="mp-q__legend" htmlFor="mp-preset">Lander class preset</label>
              <select id="mp-preset" className="mp-input" value={plan.presetId} onChange={(e) => onPlan(applyPreset(plan, e.target.value as PresetId))}>
                {PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
              </select>
              <p className="mp-q__why">Presets are starting assumptions you can change. They are not NASA values.</p>
            </div>
            <Slider label="Energy limit: min. Sun above terrain horizon" unit="%" min={0} max={100} step={1} value={plan.minSunPct} onChange={(v) => limit({ minSunPct: v })} />
            <Slider label="Thermal limit: max. longest continuous darkness" unit="h" min={6} max={240} step={6} value={plan.maxDarknessHrs} onChange={(v) => limit({ maxDarknessHrs: v })} />
            <Slider label="Comms limit: min. line of sight to Earth" unit="%" min={0} max={100} step={1} value={plan.minEarthPct} onChange={(v) => limit({ minEarthPct: v })} note={plan.comms === 'relay' ? 'A lunar relay is assumed (step 2), so this limit is not checked.' : undefined} />
          </section>

          <section className="mp-triage" aria-label="Site triage" aria-live="polite">
            <h3 className="ws-h">Site triage</h3>
            <p className="mp-triage__row">
              <span><i className="ar-verdict__mark" data-outcome="Confirmed" /> <strong>{picks.counts.Confirmed}</strong> Confirmed</span>
              <span><i className="ar-verdict__mark" data-outcome="Possible" /> <strong>{picks.counts.Possible}</strong> Possible</span>
              <span><i className="ar-verdict__mark" data-outcome="Fail" /> <strong>{picks.counts.Fail}</strong> Fail</span>
            </p>
            <p className="mp-q__why">{picks.total} candidate sites from {formatTime(plan.startMs).slice(0, 10)} for {plan.durationDays} days, cautious reading. The Moon pins show the same result.</p>
          </section>
        </>
      )}

      {step === 1 && (
        <>
          <section className="mp-sec" aria-label="Target site">
            <h3 className="ws-h">Target site</h3>
            <div className="mp-site">
              <strong>{site?.name ?? 'No site yet'}</strong>
              {tier && <span className="mp-chip">{TIER_LABEL[tier]}</span>}
              <button type="button" className="ws-toggle" aria-expanded={changeSite} onClick={() => setChangeSite((v) => !v)}>
                {changeSite ? 'Close list' : 'Change site'}
              </button>
            </div>
            {tier === 'geometric' && <p className="ar-warn" role="note">{GEOMETRIC_WARNING}</p>}
            {changeSite && sitePanel}
          </section>

          <section className="mp-sec" aria-label="Trade-offs">
            <h3 className="ws-h">Trade-offs</h3>
            {(() => {
              const cur = new Date(plan.startMs);
              const year = cur.getUTCFullYear();
              const month = cur.getUTCMonth();
              const day = cur.getUTCDate();
              const maxDay = daysInUtcMonth(year, month);
              const years = AVAILABLE_YEARS.includes(year) ? AVAILABLE_YEARS : [...AVAILABLE_YEARS, year].sort((a, b) => a - b);
              const setDate = (y: number, m: number, d: number) => {
                const clampedDay = Math.min(d, daysInUtcMonth(y, m));
                set({ startMs: Date.UTC(y, m, clampedDay), windowStartMs: null });
              };
              const setToday = () => {
                const now = new Date();
                const ny = now.getUTCFullYear();
                const targetY = AVAILABLE_YEARS.includes(ny) ? ny : AVAILABLE_YEARS[AVAILABLE_YEARS.length - 1];
                setDate(targetY, now.getUTCMonth(), now.getUTCDate());
              };
              return (
                <div className="mp-q">
                  <span className="mp-q__legend">Earliest touchdown (UTC)</span>
                  <div className="mp-date-row">
                    <select aria-label="Year (UTC)" className="mp-input" value={year} onChange={(e) => setDate(Number(e.target.value), month, day)}>
                      {years.map((y) => <option key={y} value={y}>{y}</option>)}
                    </select>
                    <select aria-label="Month (UTC)" className="mp-input" value={month} onChange={(e) => setDate(year, Number(e.target.value), day)}>
                      {MONTH_NAMES.map((name, idx) => <option key={name} value={idx}>{name}</option>)}
                    </select>
                    <select aria-label="Day (UTC)" className="mp-input" value={Math.min(day, maxDay)} onChange={(e) => setDate(year, month, Number(e.target.value))}>
                      {Array.from({ length: maxDay }, (_, i) => i + 1).map((d) => <option key={d} value={d}>{String(d).padStart(2, '0')}</option>)}
                    </select>
                    <button type="button" className="ws-toggle" onClick={setToday}>Today</button>
                  </div>
                  <p className="mp-q__why">The year-long search starts here. Dates are UTC; Sun and Earth positions exist for 1969 to 1972, 2019 and 2024 to 2040.</p>
                </div>
              );
            })()}
            <div className="mp-q">
              <label className="mp-q__legend" htmlFor="mp-duration">Mission duration (days)</label>
              <div className="mp-dur-row">
                <input
                  id="mp-duration"
                  className="mp-input mp-dur-input"
                  type="number"
                  min={1}
                  max={29}
                  step={1}
                  inputMode="numeric"
                  value={durationDraft}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setDurationDraft(raw);
                    if (/^\d+$/.test(raw)) {
                      const n = Number(raw);
                      if (n >= 1 && n <= 29) limit({ durationDays: n, windowStartMs: null });
                    }
                  }}
                  onBlur={() => {
                    const parsed = Number.parseInt(durationDraft, 10);
                    const clamped = Number.isFinite(parsed) ? Math.max(1, Math.min(29, parsed)) : Math.round(plan.durationDays);
                    setDurationDraft(String(clamped));
                    if (clamped !== plan.durationDays) limit({ durationDays: clamped, windowStartMs: null });
                  }}
                />
                <span className="mp-dur-unit">days (1–29)</span>
              </div>
              <p className="mp-q__why">Integer mission length up to one lunar day/night cycle (29 days).</p>
            </div>
            <Slider label="Solar mast height offset" unit="m" min={0} max={20} step={1} value={plan.mastM} onChange={(v) => set({ mastM: v })} note="Recorded in the brief only. The horizon files assume a 2 m lander, so this does not change any result here." />
            <Seg legend="Comms architecture" options={[{ value: 'dte', label: 'Direct-to-Earth (DTE)', hint: '' }, { value: 'relay', label: 'Lunar relay assumed', hint: 'Assumption: relaxes the Earth limit.' }]} value={plan.comms} onChange={(v) => set({ comms: v })} />
            <Seg legend="Time zone" options={[{ value: 'utc', label: 'UTC', hint: '' }, { value: 'colombo', label: 'UTC+5:30', hint: 'Asia/Colombo' }]} value={zone} onChange={setZone} />
          </section>

          <section className="mp-sec" aria-label="Launch search">
            <h3 className="ws-h">Launch feasibility, next 365 days</h3>
            <div className="ws-row"><SourceTag source="derived" /><SourceTag source="assumption" /></div>
            {yearCoverage && <p className="ar-warn" role="status">{yearCoverage}</p>}
            {siteId && windowMs !== null && !opsRes && <ScienceRetry science={science} scenario={{ siteId, landerClass, startMs: windowMs, durationMs: dur }} />}
            {yearSc && yearError && <ScienceRetry science={science} scenario={yearSc} bodies={['sun']} />}
            {!yearCoverage && !year && siteId && !yearError && <p className="ws-summary" role="status">Computing a year of Sun intervals…</p>}
            {points.length > 0 && <WindowHeatmap points={points} earthPoints={earthPoints} earthLimit={{ minEarthPct: plan.minEarthPct, comms: plan.comms }} limits={limits} startMs={plan.startMs} windows={windows} zone={zone} />}
            {points.length > 0 && (
              <>
                <h3 className="ws-h">Top launch windows</h3>
                {windows.length === 0 ? (
                  <p className="ws-summary">No start date is Confirmed against these limits. Loosen a limit or change the duration.</p>
                ) : (
                  <div className="mp-table-wrap">
                    <table className="mp-table">
                      <caption className="mp-sr">Top launch windows, cautious reading first</caption>
                      <thead>
                        <tr>
                          <th scope="col">Rank</th>
                          <th scope="col">Touchdown start ({zone === 'utc' ? 'UTC' : 'UTC+5:30'})</th>
                          <th scope="col">Sun above terrain horizon (cautious / optimistic)</th>
                          <th scope="col">Longest darkness (cautious / optimistic)</th>
                          <th scope="col">Launch-slip buffer{earthPoints ? '' : ' (Sun limits only)'}</th>
                          {plan.comms === 'dte' && <th scope="col">Line of sight to Earth (cautious)</th>}
                          <th scope="col">Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {windows.map((w, k) => {
                          const full = reading(w.startEpochUtc)?.reading ?? null;
                          const darkO = full ? `${f1(full.darknessHrs.optimistic)} h` : 'computing';
                          return (
                            <tr key={w.startEpochUtc} data-loaded={loadedStartMs === w.startEpochUtc}>
                              <td>{k + 1}</td>
                              <td>{formatTime(w.startEpochUtc, zone)}</td>
                              <td>{p0(w.cautiousMetrics.sunPct)} / {p0(full ? full.sunPct.optimistic : w.optimisticMetrics.sunPct)}</td>
                              <td>{f1(w.cautiousMetrics.darknessHrs)} h / {darkO}</td>
                              <td>+{w.slipBufferDays} d</td>
                              {plan.comms === 'dte' && <td>{w.earthPct ? p0(w.earthPct.cautious) : 'checking'}</td>}
                              <td>
                                <button type="button" className="ws-toggle" onClick={() => { set({ windowStartMs: w.startEpochUtc }); if (siteId) onLoadWindow(w.startEpochUtc, siteId); }}>
                                  {loadedStartMs === w.startEpochUtc ? 'Loaded' : 'Load window'}
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
                <p className="mp-q__why">Load window moves the clock to touchdown, sets it as scenario B in Compare (A is your earliest date), and updates the Moon. Optimistic darkness is read from the full window once it is computed. The year strip checks Sun above terrain horizon and darkness; line of sight to Earth is checked for the top windows.</p>
              </>
            )}
          </section>
        </>
      )}

      {step === 2 && (
        <section className="mp-sec" aria-label="Surface operations">
          <h3 className="ws-h">Surface operations schedule</h3>
          {!siteId || windowMs === null ? (
            <p className="ws-summary">Find a Confirmed launch window in step 2 first.</p>
          ) : !schedule ? (
            <p className="ws-summary" role="status">Computing the schedule…</p>
          ) : (
            <>
              <p className="ws-summary">
                {site?.name}. T+0 is {formatTime(windowMs, zone)}; T+{plan.durationDays} d is {formatTime(windowMs + dur, zone)}. Cautious reading: marginal (near the horizon) counts as not available.
              </p>
              {tier === 'geometric' && <p className="ar-warn" role="note">{GEOMETRIC_WARNING}</p>}
              {windows.length > 1 && (
                <Seg legend="Window" options={windows.map((w, k) => ({ value: w.startEpochUtc, label: `Rank ${k + 1}`, hint: formatTime(w.startEpochUtc, zone) }))} value={windowMs} onChange={(v) => { set({ windowStartMs: v }); if (siteId) onLoadWindow(v, siteId); }} />
              )}
              {!loaded && (
                <button type="button" className="ef-next" onClick={() => siteId && onLoadWindow(windowMs, siteId)}>
                  Load this window on the clock
                </button>
              )}
              <OpsScheduleBar schedule={schedule} startMs={windowMs} endMs={windowMs + dur} maxDarknessHours={plan.maxDarknessHrs} loaded={loaded} onSeek={(ms) => clock.setTime(ms)} zone={zone} />
              <section className="mp-events" aria-label="Critical events">
                <h3 className="ws-h">Critical events</h3>
                {schedule.longestDarknessEvent ? (
                  <p className="mp-event" data-alert={schedule.thermalLimitExceeded}>
                    <strong>Longest continuous darkness:</strong> {formatTime(schedule.longestDarknessEvent.startMs, zone)} to {formatTime(schedule.longestDarknessEvent.endMs, zone)}, {f1(schedule.longestDarknessEvent.durationHrs)} h.{' '}
                    {schedule.thermalLimitExceeded ? `Exceeds your ${plan.maxDarknessHrs} h thermal limit by ${f1(-schedule.longestDarknessEvent.marginHrs)} h.` : `Margin against your ${plan.maxDarknessHrs} h thermal limit: ${f1(schedule.longestDarknessEvent.marginHrs)} h.`}
                  </p>
                ) : <p className="mp-event"><strong>Longest continuous darkness:</strong> none in this window.</p>}
                {schedule.longestEarthBlackoutEvent ? (
                  <p className="mp-event"><strong>Longest blackout of line of sight to Earth:</strong> {formatTime(schedule.longestEarthBlackoutEvent.startMs, zone)} to {formatTime(schedule.longestEarthBlackoutEvent.endMs, zone)}, {f1(schedule.longestEarthBlackoutEvent.durationHrs)} h.</p>
                ) : <p className="mp-event"><strong>Longest blackout of line of sight to Earth:</strong> none in this window.</p>}
              </section>
              <DataTable
                caption="Surface operations schedule"
                label="Show schedule table"
                columns={['Start', 'End', 'State', 'Hours']}
                rows={schedule.segments.map((g) => [formatTime(g.startMs, zone), formatTime(g.endMs, zone), g.state, f1((g.endMs - g.startMs) / 3_600_000)])}
              />
              <div className="mp-brief">
                <button type="button" className="ef-next" onClick={copyBrief} disabled={!opsRes?.reading}>Copy Mission Brief</button>
                <p className="mp-q__why" role="status">{copied || 'Markdown with the site, your limits, cautious and optimistic values, critical events and a link to this plan.'}</p>
              </div>
            </>
          )}
        </section>
      )}

      {step === 3 && (
        <section className="mp-sec" aria-label="Flight and time path">
          <h3 className="ws-h">Flight and time path</h3>
          <div className="ws-row"><SourceTag source="assumption" /></div>
          {!siteId || windowMs === null ? (
            <p className="ws-summary">Find a Confirmed launch window in step 2 first. The flight is planned back from touchdown.</p>
          ) : (
            <>
              <p className="ws-summary">
                Earth to {site?.name}: launch {plan.transitDays} days before touchdown on {formatTime(windowMs, zone)}, then {plan.durationDays} days on the surface.
              </p>
              <Seg legend="Transit time, launch to touchdown" why="Your assumption. Apollo 11 took about 4 days from launch to landing. The route and phase timing below are a typical shape, not a trajectory design." options={[3, 4, 5, 6].map((d) => ({ value: d, label: `${d} d`, hint: '' }))} value={plan.transitDays as 3} onChange={(v) => set({ transitDays: v })} />
              <Seg legend="Time zone" options={[{ value: 'utc', label: 'UTC', hint: '' }, { value: 'colombo', label: 'UTC+5:30', hint: 'Asia/Colombo' }]} value={zone} onChange={setZone} />
              <FlightPath touchdownMs={windowMs} transitDays={plan.transitDays} surfaceDays={plan.durationDays} zone={zone} />
              {tier === 'geometric' && <p className="ar-warn" role="note">{GEOMETRIC_WARNING}</p>}
            </>
          )}
        </section>
      )}

      <footer className="mp-foot">
        <button type="button" className="ws-toggle" disabled={step === 0} onClick={() => setStep(step - 1)}>Back</button>
        <button type="button" className="ef-next" onClick={() => (step === STEPS.length - 1 ? onReview?.() : setStep(step + 1))}>
          {step === STEPS.length - 1 ? 'Review the mission' : 'Next step'}
        </button>
      </footer>
    </div>
  );
}
