import { useId, useMemo, useState, type ReactNode } from 'react';
import type { ClockStore } from '../../core/clock';
import {
  DURATIONS, GEOMETRIC_WARNING, PRESETS, applyPreset, buildOpsSchedule, classify, durationMs, edit, findTopLaunchWindows, formatMissionBrief,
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
import { GOAL, PRIORITY, REGION, VEHICLE, WHY, type Opt } from './options';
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
}

/**
 * Mission planner in three steps: spacecraft limits (your assumptions), trade-offs with a year-long launch
 * search, and the surface operations schedule with a copyable brief. Limits are never NASA values; outcomes
 * are cautious-first (Confirmed, Possible, Fail). All numbers come from the same science store as the rest of the app.
 */
export function MissionPlanner({ landerClass = 'medium', plan, onPlan, sites, clock, sitePanel, onLoadWindow, loadedStartMs, permalink }: MissionPlannerProps) {
  const [step, setStep] = useState(0);
  const [zone, setZone] = useState<Zone>('utc');
  const [changeSite, setChangeSite] = useState(false);
  const [copied, setCopied] = useState('');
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
  const year = yearSc && !yearCoverage ? science.scenario(yearSc, ['sun']) : null;
  const yearError = yearSc ? requestFailure(science, yearSc, ['sun']) : null;
  const points = useMemo(
    () => (year ? delayExplorer(year.sunResult, { candidateStarts: { startMs: plan.startMs, endMs: plan.startMs + 365 * DAY_MS }, durationMs: dur, stepMs: DAY_MS }).points : []),
    [year, plan.startMs, dur],
  );
  const limits = { minSunPct: plan.minSunPct, maxDarknessHrs: plan.maxDarknessHrs, durationDays: plan.durationDays };
  const windows = useMemo(
    () =>
      siteId && points.length
        ? findTopLaunchWindows(points, { ...limits, minEarthPct: plan.minEarthPct, comms: plan.comms }, 3, (t) => {
            const r = science.scenario({ siteId, landerClass, startMs: t, durationMs: dur });
            return r ? readMetrics(r.metrics)?.earthPct : undefined;
          })
        : [],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `version` changes when a result arrives
    [points, siteId, plan.minSunPct, plan.maxDarknessHrs, plan.minEarthPct, plan.comms, dur, science, version, landerClass],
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
            <Seg legend="Kind of mission" why={WHY.vehicle} options={VEHICLE} value={plan.vehicle} onChange={(v) => set({ vehicle: v })} />
            <Seg legend="Main goal" why={WHY.goal} options={GOAL} value={plan.goal} onChange={(v) => set({ goal: v })} />
            <Seg legend="Where on the Moon" why={WHY.region} options={REGION} value={plan.region} onChange={(v) => set({ region: v })} />
            <RegionSketch region={plan.region} />
            <Seg legend="Sites with no terrain data" why={WHY.flat} options={[{ value: 'in', label: 'Include, flagged', hint: '' }, { value: 'out', label: 'Leave out', hint: '' }]} value={plan.includeFlat ? 'in' : 'out'} onChange={(v) => set({ includeFlat: v === 'in' })} />
            <Seg legend="If two sites are close, which matters more" why={WHY.priority} options={PRIORITY} value={plan.priority} onChange={(v) => set({ priority: v })} />
            <div className="mp-q">
              <label className="mp-q__legend" htmlFor="mp-slope">Steepest slope you can land on (optional)</label>
              <p className="mp-q__why">{WHY.slope}</p>
              <input id="mp-slope" className="mp-input" type="number" min={0} max={45} inputMode="decimal" placeholder="Not sure" value={plan.maxSlopeDeg ?? ''} onChange={(e) => set({ maxSlopeDeg: e.target.value === '' ? null : Number(e.target.value) })} />
            </div>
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
            <div className="mp-q">
              <label className="mp-q__legend" htmlFor="mp-start">Earliest touchdown (UTC)</label>
              <input id="mp-start" className="mp-input" type="date" min="1969-01-01" max="2040-11-30" value={new Date(plan.startMs).toISOString().slice(0, 10)}
                onChange={(e) => { const ms = Date.parse(`${e.target.value}T00:00:00Z`); if (Number.isFinite(ms)) set({ startMs: ms, windowStartMs: null }); }} />
              <p className="mp-q__why">The year-long search starts here. Dates are UTC; Sun and Earth positions exist for 1969 to 1972, 2019 and 2024 to 2040.</p>
            </div>
            <Seg legend="Mission duration" options={DURATIONS.map((d) => ({ value: d, label: `${d} d`, hint: '' }))} value={plan.durationDays as 3} onChange={(v) => limit({ durationDays: v, windowStartMs: null })} />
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
            {points.length > 0 && <WindowHeatmap points={points} limits={limits} startMs={plan.startMs} windows={windows} zone={zone} />}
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
                          <th scope="col">Launch-slip buffer</th>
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
        <button type="button" className="ef-next" onClick={() => setStep(step === STEPS.length - 1 ? 0 : step + 1)}>
          {step === STEPS.length - 1 ? 'Review limits' : 'Next step'}
        </button>
      </footer>
    </div>
  );
}
