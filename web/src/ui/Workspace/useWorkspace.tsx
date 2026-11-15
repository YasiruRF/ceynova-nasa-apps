import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { ExplainerId } from '../../content/explainers';
import type { ClockStore } from '../../core/clock';
import type { Mode } from '../../core/permalink';
import type { HorizonProfile, MetricsResult, Site, Sky } from '../../core/types';
import type { ScenarioResult, ScienceStore } from '../../data/science';
import { ClearanceChart } from '../ClearanceChart/ClearanceChart';
import type { ClearanceData } from '../ClearanceChart/clearance';
import { Companion2D } from '../Companion2D/Companion2D';
import { Compare } from '../Compare/Compare';
import type { Outcome, PlannerState } from '../../core/planner';
import { EvaluateFlow, type Detail } from '../EvaluateFlow/EvaluateFlow';
import { FindSites } from '../FindSites/FindSites';
import { Learn, LearnContext } from '../Learn/Learn';
import { MissionPlanner } from '../MissionPlanner/MissionPlanner';
import { WhereToLand } from '../MissionPlanner/WhereToLand';
import { MethodPanel } from '../MethodPanel/MethodPanel';
import { MetricCards } from '../MetricCards/MetricCards';
import { TIER_LABEL } from '../MoonView/labels';
import type { PanelItem } from '../PanelManager';
import { PowerPanel } from '../PowerPanel/PowerPanel';
import { QuickJumps, type QuickJumpsProps } from '../QuickJumps/QuickJumps';
import { Readouts } from '../Readouts/Readouts';
import { SitePicker, type SitePickerProps } from '../SitePicker/SitePicker';
import { SkyPath } from '../SkyPath/SkyPath';
import type { SkyPathData } from '../SkyPath/plot';
import { smoothly } from '../smooth';
import { ScienceCountdown } from './ScienceCountdown';
import type { TimelineData } from '../Timeline/timelineLayout';
import { Brief, DatesTrip } from '../Journey/Trips';
import { MissionSummary, type SummaryData } from '../MissionPlanner/MissionSummary';
import { JOURNEY_SCREENS, PLAN_SCREENS, WORKSPACE_PANELS, type JourneyScreen, type WorkspaceBinding, type WorkspacePanelId } from './workspace';

/** Everything the workspace panels read. Grows with each panel; App owns the state. */
export interface WorkspaceContext {
  clock: ClockStore;
  /** Clearance series for the selected site, or null. */
  clearance: ClearanceData | null;
  /** Intervals and metrics for the selected site, or null. */
  timeline: TimelineData | null;
  metrics: MetricsResult | null;
  /** The selected site's full result over the clock window, or null while it is computed. */
  result: ScenarioResult | null;
  skyPath: SkyPathData | null;
  /** Sun and Earth sky position at a time for the selected site, or null. */
  sunSkyAt: ((tMs: number) => Sky | null) | null;
  earthSkyAt: ((tMs: number) => Sky | null) | null;
  science: ScienceStore;
  ephemerisReady: boolean;
  /** Start of the clock window: scenario A starts here. */
  windowStartMs: number;
  sites: Site[] | null;
  selectedId: string | null;
  onSelect: (id: string) => void;
  sitePicker: Pick<SitePickerProps, 'onCustom' | 'custom' | 'outcomeProfileId' | 'onOutcomeProfile' | 'outcomes'>;
  /** Site and horizon the numbers on screen use. */
  activeSite: Site | null;
  horizon: HorizonProfile | null;
  landerClass: import('../../core/types').LanderClass;
  onLanderClass: (c: import('../../core/types').LanderClass) => void;
  /** Restored from a share link. */
  initial?: { panel?: string; detail?: 'simple' | 'science'; planLink?: boolean };
  onRetryData: () => void;
  dataError: string | null;
  mode: Mode;
  onMode: (m: Mode) => void;
  dateWindow: Omit<QuickJumpsProps, 'sites'>;
  planner: {
    plan: PlannerState;
    setPlan: (p: PlannerState) => void;
    page: boolean;
    setPage: (on: boolean) => void;
    onOutcomes: (o: Record<string, Outcome> | null) => void;
    /** Jumps the clock to a window and keeps the site; the app also pins Compare's scenario B to it. */
    onLoadWindow: (startMs: number, siteId: string) => void;
    /** Scenario A and B starts for Compare after a window was loaded, or null. */
    compareLoad: { aStartMs: number; shiftDays: number; nonce: number } | null;
    loadedStartMs: number;
    permalink: () => string;
  };
}

export function useWorkspace(ctx: WorkspaceContext): WorkspaceBinding {
  const [open, setOpen] = useState<ReadonlySet<string>>(() => {
    const id = ctx.initial?.panel;
    return new Set(id && WORKSPACE_PANELS.some((p) => p.id === id && id !== 'pagemain' && id !== 'advisor') ? [id] : []);
  });
  const [detail, setDetail] = useState<Detail>(ctx.initial?.detail ?? 'simple');
  const [learnId, setLearnId] = useState<ExplainerId | null>(null);
  // The guided journey: one screen at a time in Simple mode. Landing doors set it; null means the Moon alone.
  const [screen, setScreenRaw] = useState<JourneyScreen | null>(() => {
    const id = ctx.initial?.panel;
    const name = id?.startsWith('g') ? id.slice(1) : '';
    return (JOURNEY_SCREENS as readonly string[]).includes(name) ? (name as JourneyScreen) : null;
  });
  const [route, setRoute] = useState<'pick' | 'plan'>(() => (ctx.initial?.planLink || PLAN_SCREENS.includes((ctx.initial?.panel ?? '').slice(1)) ? 'plan' : 'pick'));
  // Walking a plan screen puts the guide on the plan route; any other screen except the shared Brief puts it back on the pick route.
  const setScreen = useCallback((s: JourneyScreen | null) => {
    if (s && s !== 'brief') setRoute(PLAN_SCREENS.includes(s) ? 'plan' : 'pick');
    setScreenRaw(s);
  }, []);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [summaryData, setSummaryData] = useState<SummaryData | null>(null);
  // Plain update, not smoothly(): it is called from the questionnaire's submit, where a view transition drops the change.
  const show = useCallback((id: string) => { setScreen(null); setOpen(new Set([id])); }, []);
  const toggle = useCallback(
    // One panel at a time keeps the screen clear: opening another replaces it, opening it again closes it.
    (id: string) => smoothly(() => { setScreen(null); setOpen((prev) => (prev.has(id) ? new Set<string>() : new Set([id]))); }),
    [],
  );
  // A "?" chip opens the Learn panel at its explainer.
  const openLearn = useCallback((id: ExplainerId) => {
    smoothly(() => {
      setLearnId(id);
      setOpen(new Set(['learn']));
    });
  }, []);

  const {
    clock, clearance, timeline, metrics, result, skyPath, sunSkyAt, earthSkyAt, science, ephemerisReady, windowStartMs,
    sites, selectedId, onSelect, sitePicker, activeSite, horizon, landerClass, onLanderClass, onRetryData, dataError, mode, onMode, dateWindow, planner,
  } = ctx;
  const [pageTab, setPageTab] = useState('plan');
  const planPage = planner.page;
  const scienceVersion = science.version();
  const selectedScenario = selectedId ? { siteId: selectedId, landerClass,
    startMs: dateWindow.windowStartMs, durationMs: dateWindow.windowDurationMs } : null;
  const failed = selectedScenario ? (['sun', 'earth'] as const).map((body) => science.bodyState(selectedScenario, body))
    .find((state) => state.status === 'error') : undefined;
  const computationError = failed?.status === 'error' ? failed.message : null;
  const selectedSite = sites?.find((s) => s.id === selectedId) ?? null;
  // The illustrative solar input lives in Planner mode only (Part 10) and never enters game scoring.
  const panels = useMemo(() => WORKSPACE_PANELS.filter((p) => mode === 'planner' || p.id !== 'power'), [mode]);

  const { setPage } = planner;
  const enterPlan = useCallback(() => { setOpen(new Set()); setPageTab('plan'); setPage(true); }, [setPage]);
  const exitPlan = useCallback(() => { setSummaryOpen(false); setPage(false); }, [setPage]);

  const built = useMemo(() => {
    const content = (id: WorkspacePanelId | 'brief' | 'dates' | 'lander'): ReactNode => {
      switch (id) {
        case 'evaluate':
          return (
            <EvaluateFlow
              sitePanel={
                sites ? <SitePicker sites={sites} selectedId={selectedId} onSelect={onSelect} {...sitePicker} /> : <p className="ws-empty">The site list is still loading.</p>
              }
              datePanel={<QuickJumps sites={sites ?? []} {...dateWindow} />}
              site={selectedSite}
              horizon={horizon}
              metrics={metrics}
              result={result}
              detail={detail}
              onDetail={setDetail}
              limits={route === 'plan' || !screen ? planner.plan : undefined}
              flight={{
                touchdownMs: dateWindow.windowStartMs,
                transitDays: planner.plan.transitDays,
                surfaceDays: Math.max(1, Math.round(dateWindow.windowDurationMs / 86_400_000)),
              }}
              landerClass={landerClass}
              onLanderClass={onLanderClass}
              onJump={(t) => clock.setTime(t)}
              onCompare={() => (planPage ? setPageTab('compare') : toggle('compare'))}
              bare={screen !== null}
              onTrip={screen !== null ? (t) => setScreen(t) : undefined}
            />
          );
        case 'advisor':
          return sites ? (
            <WhereToLand
              landerClass={landerClass}
              plan={planner.plan}
              sites={sites}
              onTarget={(siteId) => {
                planner.setPlan({ ...planner.plan, siteId });
                onSelect(siteId);
                if (screen !== null) setScreen('psummary');
              }}
              onShow={(startMs, durationMs, siteId) => dateWindow.onWindow(startMs, durationMs, siteId)}
              onOutcomes={planner.onOutcomes}
              onEdit={() => (screen !== null ? setScreen('plan') : setPageTab('plan'))}
            />
          ) : (
            <p className="ws-empty">The site list is still loading.</p>
          );
        case 'pagemain': {
          if (pageTab === 'plan') {
            return sites ? (
              <MissionPlanner
                landerClass={landerClass}
                plan={planner.plan}
                onPlan={planner.setPlan}
                sites={sites}
                clock={clock}
                sitePanel={<SitePicker sites={sites} selectedId={planner.plan.siteId ?? selectedId} onSelect={(siteId) => { planner.setPlan({ ...planner.plan, siteId, windowStartMs: null }); onSelect(siteId); }} {...sitePicker} />}
                onLoadWindow={planner.onLoadWindow}
                onSummaryData={setSummaryData}
                onReview={() => smoothly(() => (screen !== null ? setScreen('psummary') : setSummaryOpen(true)))}
                loadedStartMs={planner.loadedStartMs}
                permalink={planner.permalink}
              />
            ) : (
              <p className="ws-empty">The site list is still loading.</p>
            );
          }
          return content(pageTab as WorkspacePanelId);
        }
        case 'summary':
          return summaryData ? <MissionSummary data={summaryData} onClose={() => smoothly(() => (screen !== null ? setScreen('plan') : setSummaryOpen(false)))} /> : <p className="ws-empty">Nothing to summarise yet. Choose a site and a launch window in the planner.</p>;
        case 'sites':
          return sites ? (
            <SitePicker sites={sites} selectedId={selectedId} onSelect={onSelect} {...sitePicker} />
          ) : (
            <p className="ws-empty">The site list is still loading.</p>
          );
        case 'companion':
          return <Companion2D clock={clock} sites={sites ?? []} selected={selectedSite} ephemerisReady={ephemerisReady} />;
        case 'readouts':
          return (
            <div className="ws-stack">
              {selectedId && <ScienceCountdown clock={clock} science={science} scenario={{
                siteId: selectedId, landerClass, startMs: dateWindow.windowStartMs, durationMs: dateWindow.windowDurationMs,
              }} onRetry={onRetryData} />}
              {dataError && <p role="alert">{dataError}</p>}
              {activeSite && <Readouts clock={clock} site={activeSite} horizon={horizon} ephemerisReady={ephemerisReady} />}
              {selectedSite && !metrics && !computationError && <p className="ws-summary" role="status">Computing intervals for this site…</p>}
              {metrics ? <MetricCards metrics={metrics} mock={false} /> : computationError ? <p role="alert">Metrics unavailable: {computationError}</p> : <MetricCards metrics={null} mock={false} />}
            </div>
          );
        case 'chart':
          return <ClearanceChart clock={clock} data={clearance} mock={false} />;
        case 'skypath':
          return <SkyPath clock={clock} data={skyPath} />;
        case 'compare':
          return (
            <Compare
              landerClass={landerClass}
              key={planner.compareLoad?.nonce ?? 0}
              clock={clock}
              sites={sites ?? []}
              siteA={selectedSite}
              startMs={planner.compareLoad?.aStartMs ?? windowStartMs}
              durationMs={dateWindow.windowDurationMs}
              initialShift={planner.compareLoad?.shiftDays}
              limits={route === 'plan' || !screen ? planner.plan : undefined}
              mock={false}
            />
          );
        case 'find':
          return (
            <FindSites
              sites={sites ?? []}
              selectedId={selectedId}
              onSelect={onSelect}
              mode={mode}
              onMode={onMode}
              profileId={sitePicker.outcomeProfileId}
              onProfile={sitePicker.onOutcomeProfile}
              outcomes={sitePicker.outcomes}
              windowStartMs={windowStartMs}
              challenges={{ startMs: windowStartMs, science, landerClass }}
            />
          );
        case 'date':
          return <QuickJumps sites={sites ?? []} {...dateWindow} />;
        case 'power':
          return <PowerPanel result={result} sunSkyAt={sunSkyAt} />;
        case 'method':
          return <MethodPanel site={activeSite} horizon={horizon} mock={false} />;
        case 'lander':
          return (
            <label className="ef-lander">
              Lander size
              <select className="ws-input" value={landerClass} onChange={(e) => { const c = e.target.value as import('../../core/types').LanderClass; smoothly(() => onLanderClass(c)); }}>
                <option value="small">Small</option>
                <option value="medium">Medium</option>
                <option value="large">Large</option>
              </select>
            </label>
          );
        case 'brief':
          return selectedSite ? (
            <Brief site={selectedSite} metrics={metrics} startMs={dateWindow.windowStartMs} durationMs={dateWindow.windowDurationMs}
              limits={planner.plan} permalink={planner.permalink} />
          ) : <p className="ws-empty">Choose a site first.</p>;
        case 'dates':
          return selectedSite ? (
            <DatesTrip landerClass={landerClass} site={selectedSite} startMs={dateWindow.windowStartMs} durationMs={dateWindow.windowDurationMs}
              onPick={(ms) => { dateWindow.onWindow(ms, dateWindow.windowDurationMs); setScreen('answer'); }} />
          ) : <p className="ws-empty">Choose a site first.</p>;
        case 'learn':
          return (
            <div className="ws-stack">
              <div className="ws-row">
                <button type="button" className="ws-btn" onClick={() => (screen !== null ? setScreen('date') : show('date'))}>Visit a historical landing</button>
                <button type="button" className="ws-btn" onClick={() => (screen !== null ? setScreen('find') : show('find'))}>Try a challenge</button>
              </div>
              <Learn
                clock={clock}
                openId={learnId}
                sunSkyAt={sunSkyAt}
                earthSkyAt={earthSkyAt}
                marginDeg={result?.marginDeg}
                tierLabel={result ? TIER_LABEL[result.tier] : undefined}
              />
            </div>
          );
      }
    };
    // On the planner page the working panel and the answer are always open, side by side with the Moon.
    const shown = planPage ? panels.filter((p) => p.id === 'pagemain' || p.id === 'advisor' || (p.id === 'summary' && summaryOpen)) : panels.filter((p) => open.has(p.id) && p.id !== 'summary');
    const wrap = (id: WorkspacePanelId | 'brief' | 'dates' | 'lander') => <LearnContext.Provider value={openLearn}>{content(id)}</LearnContext.Provider>;
    const closeFor = (id: WorkspacePanelId) => {
      if (id === 'summary') return () => setSummaryOpen(false);
      if (id === 'pagemain' || id === 'advisor') return exitPlan;
      return () => toggle(id);
    };
    return {
      items: shown.map((p) => ({ id: p.id, width: p.width, content: wrap(p.id), onClose: closeFor(p.id) })) as PanelItem[],
      render: wrap as (id: string) => ReactNode,
    };
  }, [screen, summaryOpen, summaryData,
    scienceVersion, computationError, open, panels, clock, clearance, timeline, metrics, result, skyPath, sunSkyAt, earthSkyAt, science, ephemerisReady, windowStartMs,
    selectedSite, sites, selectedId, onSelect, sitePicker, activeSite, horizon, landerClass, onRetryData, dataError, mode, onMode, dateWindow, learnId, openLearn, onLanderClass, show, detail, toggle, planner, planPage, pageTab, exitPlan,
  ]);

  const { items, render } = built;
  // On the plan route the planner's site becomes the selected site, so the map shows it and the brief can use it.
  const planSiteId = summaryData?.siteId;
  useEffect(() => {
    if (route === 'plan' && screen && planSiteId && planSiteId !== selectedId) onSelect(planSiteId);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the planner's site changes
  }, [planSiteId, route, screen]);
  const planOpen = useMemo<ReadonlySet<string>>(() => new Set(summaryOpen ? ['pagemain', 'advisor', 'summary'] : ['pagemain', 'advisor']), [summaryOpen]);
  return { open: planPage ? planOpen : open, detail, setDetail, toggle, show, planPage, enterPlan, exitPlan, pageTab, setPageTab, items, panels, summaryOpen, route, hasSummary: summaryData !== null, screen, setScreen, render };
}
