import { useCallback, useMemo, useState, type ReactNode } from 'react';
import type { HorizonProfile, Site } from '../../core/types';
import { smoothly } from '../smooth';
import type { ClockStore } from '../../core/clock';
import { ClearanceChart } from '../ClearanceChart/ClearanceChart';
import type { ClearanceData } from '../ClearanceChart/clearance';
import type { Metrics } from '../../core/types';
import { MetricCards } from '../MetricCards/MetricCards';
import { Readouts } from '../Readouts/Readouts';
import { TimeRemaining } from '../TimeRemaining/TimeRemaining';
import type { TimelineData } from '../Timeline/timelineLayout';
import { Companion2D } from '../Companion2D/Companion2D';
import { Compare } from '../Compare/Compare';
import { MethodPanel } from '../MethodPanel/MethodPanel';
import type { PanelItem } from '../PanelManager';
import { SitePicker, type SitePickerProps } from '../SitePicker/SitePicker';
import { WORKSPACE_PANELS, type WorkspaceBinding, type WorkspacePanelId } from './workspace';

/** Everything the workspace panels read. Grows with each panel; App owns the state. */
export interface WorkspaceContext {
  clock: ClockStore;
  /** Clearance series for the selected site, or null. */
  clearance: ClearanceData | null;
  /** Intervals and metrics for the selected site, or null. */
  timeline: TimelineData | null;
  metrics: Metrics | null;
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
  /** True while charts come from the mock science layer. */
  mock: boolean;
}

export function useWorkspace(ctx: WorkspaceContext): WorkspaceBinding {
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());
  const toggle = useCallback(
    // One panel at a time keeps the screen clear: opening another replaces it, opening it again closes it.
    (id: string) => smoothly(() => setOpen((prev) => (prev.has(id) ? new Set<string>() : new Set([id])))),
    [],
  );

  const { clock, clearance, timeline, metrics, ephemerisReady, windowStartMs, sites, selectedId, onSelect, sitePicker, activeSite, horizon, mock } = ctx;
  const selectedSite = sites?.find((s) => s.id === selectedId) ?? null;
  const items = useMemo<PanelItem[]>(() => {
    const content = (id: WorkspacePanelId): ReactNode => {
      switch (id) {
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
              <MetricCards metrics={metrics} mock={mock} />
            </div>
          );
        case 'chart':
          return <ClearanceChart clock={clock} data={clearance} mock={mock} />;
        case 'compare':
          return <Compare clock={clock} sites={sites ?? []} siteA={selectedSite} startMs={windowStartMs} mock={mock} />;
        case 'method':
          return <MethodPanel site={activeSite} horizon={horizon} mock={mock} />;
      }
    };
    return WORKSPACE_PANELS.filter((p) => open.has(p.id)).map((p) => ({ id: p.id, width: p.width, content: content(p.id) }));
  }, [open, clock, clearance, timeline, metrics, ephemerisReady, windowStartMs, selectedSite, sites, selectedId, onSelect, sitePicker, activeSite, horizon, mock]);

  return { open, toggle, items };
}
