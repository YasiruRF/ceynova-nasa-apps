import { useCallback, useMemo, useState, type ReactNode } from 'react';
import type { ExplainerId } from '../../content/explainers';
import type { ClockStore } from '../../core/clock';
import type { Mode } from '../../core/permalink';
import type { HorizonProfile, MetricsResult, Site, Sky } from '../../core/types';
import type { ScenarioResult, ScienceStore } from '../../data/science';
import { ClearanceChart } from '../ClearanceChart/ClearanceChart';
import type { ClearanceData } from '../ClearanceChart/clearance';
import { Companion2D } from '../Companion2D/Companion2D';
import { Compare } from '../Compare/Compare';
import { AdvisorResults } from '../Advisor/AdvisorResults';
import type { Answers } from '../../core/missionAdvisor';
import type { Outcome } from '../../core/scoringTypes';
import { EvaluateFlow, type Detail } from '../EvaluateFlow/EvaluateFlow';
import { FindSites } from '../FindSites/FindSites';
import { Learn, LearnContext } from '../Learn/Learn';
import { MissionPlanner, initialPlanner, type PlannerState } from '../MissionPlanner/MissionPlanner';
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
import { TimeRemaining } from '../TimeRemaining/TimeRemaining';
import type { TimelineData } from '../Timeline/timelineLayout';
import { WORKSPACE_PANELS, type WorkspaceBinding, type WorkspacePanelId } from './workspace';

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
  mode: Mode;
  onMode: (m: Mode) => void;
  dateWindow: Omit<QuickJumpsProps, 'sites'>;
  advisor: { answers: Answers | null; onOpenForm: () => void; onOutcomes: (o: Record<string, Outcome> | null) => void };
}

export function useWorkspace(ctx: WorkspaceContext): WorkspaceBinding {
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());
  // Planner scenarios live here so they survive closing the panel or switching experience.
  const [planner, setPlanner] = useState<PlannerState | null>(null);
  const [detail, setDetail] = useState<Detail>('simple');
  const [learnId, setLearnId] = useState<ExplainerId | null>(null);
  // Plain update, not smoothly(): it is called from the questionnaire's submit, where a view transition drops the change.
  const show = useCallback((id: string) => setOpen(new Set([id])), []);
  const toggle = useCallback(
    // One panel at a time keeps the screen clear: opening another replaces it, opening it again closes it.
    (id: string) => smoothly(() => setOpen((prev) => (prev.has(id) ? new Set<string>() : new Set([id])))),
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
    sites, selectedId, onSelect, sitePicker, activeSite, horizon, mode, onMode, dateWindow, advisor,
  } = ctx;
  const selectedSite = sites?.find((s) => s.id === selectedId) ?? null;
  // The illustrative solar input lives in Planner mode only (Part 10) and never enters game scoring.
  const panels = useMemo(() => WORKSPACE_PANELS.filter((p) => mode === 'planner' || p.id !== 'power'), [mode]);

  const items = useMemo<PanelItem[]>(() => {
    const content = (id: WorkspacePanelId): ReactNode => {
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
              onCompare={() => toggle('compare')}
            />
          );
        case 'advisor':
          return advisor.answers && sites ? (
            <AdvisorResults
              answers={advisor.answers}
              sites={sites}
              onShow={(startMs, durationMs, siteId) => dateWindow.onWindow(startMs, durationMs, siteId)}
              onEdit={advisor.onOpenForm}
              onOutcomes={advisor.onOutcomes}
            />
          ) : (
            <p className="ws-empty">Answer a few questions first.</p>
          );
        case 'planner': {
          if (!sites?.length) return <p className="ws-empty">The site list is still loading.</p>;
          const state = planner ?? initialPlanner(selectedId ?? sites[0].id, windowStartMs);
          return <MissionPlanner sites={sites} state={state} onState={setPlanner} />;
        }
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
              {timeline && <TimeRemaining clock={clock} sun={timeline.rows.sun} earth={timeline.rows.earth} />}
              {activeSite && <Readouts clock={clock} site={activeSite} horizon={horizon} ephemerisReady={ephemerisReady} />}
              {selectedSite && !metrics && <p className="ws-summary" role="status">Computing intervals for this site…</p>}
              <MetricCards metrics={metrics} mock={false} />
            </div>
          );
        case 'chart':
          return <ClearanceChart clock={clock} data={clearance} mock={false} />;
        case 'skypath':
          return <SkyPath clock={clock} data={skyPath} />;
        case 'compare':
          return <Compare clock={clock} sites={sites ?? []} siteA={selectedSite} startMs={windowStartMs} mock={false} />;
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
              challenges={{ startMs: windowStartMs, science }}
            />
          );
        case 'date':
          return <QuickJumps sites={sites ?? []} {...dateWindow} />;
        case 'power':
          return <PowerPanel result={result} sunSkyAt={sunSkyAt} />;
        case 'method':
          return <MethodPanel site={activeSite} horizon={horizon} mock={false} />;
        case 'learn':
          return (
            <Learn
              clock={clock}
              openId={learnId}
              sunSkyAt={sunSkyAt}
              earthSkyAt={earthSkyAt}
              marginDeg={result?.marginDeg}
              tierLabel={result ? TIER_LABEL[result.tier] : undefined}
            />
          );
      }
    };
    return panels
      .filter((p) => open.has(p.id))
      .map((p) => ({ id: p.id, width: p.width, content: <LearnContext.Provider value={openLearn}>{content(p.id)}</LearnContext.Provider> }));
  }, [
    open, panels, clock, clearance, timeline, metrics, result, skyPath, sunSkyAt, earthSkyAt, science, ephemerisReady, windowStartMs,
    selectedSite, sites, selectedId, onSelect, sitePicker, activeSite, horizon, mode, onMode, dateWindow, learnId, openLearn, detail, toggle, planner, advisor,
  ]);

  const onPlan = useCallback(() => (advisor.answers ? show('advisor') : advisor.onOpenForm()), [advisor, show]);
  return { open, toggle, show, onPlan, items, panels };
}
