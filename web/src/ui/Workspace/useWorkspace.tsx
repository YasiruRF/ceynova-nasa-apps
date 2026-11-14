import { useCallback, useMemo, useState, type ReactNode } from 'react';
import type { HorizonProfile, Site } from '../../core/types';
import type { ClockStore } from '../../core/clock';
import { ClearanceChart } from '../ClearanceChart/ClearanceChart';
import type { ClearanceData } from '../ClearanceChart/clearance';
import { MethodPanel } from '../MethodPanel/MethodPanel';
import type { PanelItem } from '../PanelManager';
import { SitePicker, type SitePickerProps } from '../SitePicker/SitePicker';
import { WORKSPACE_PANELS, type WorkspaceBinding, type WorkspacePanelId } from './workspace';

/** Everything the workspace panels read. Grows with each panel; App owns the state. */
export interface WorkspaceContext {
  clock: ClockStore;
  /** Clearance series for the selected site, or null. */
  clearance: ClearanceData | null;
  sites: Site[] | null;
  selectedId: string | null;
  onSelect: (id: string) => void;
  sitePicker: Pick<SitePickerProps, 'onCustom' | 'custom'>;
  /** Site and horizon the numbers on screen use. */
  activeSite: Site | null;
  horizon: HorizonProfile | null;
  /** True while charts come from the mock science layer. */
  mock: boolean;
}

export function useWorkspace(ctx: WorkspaceContext): WorkspaceBinding {
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());
  const toggle = useCallback(
    (id: string) =>
      setOpen((prev) => {
        const next = new Set(prev);
        if (!next.delete(id)) next.add(id);
        return next;
      }),
    [],
  );

  const { clock, clearance, sites, selectedId, onSelect, sitePicker, activeSite, horizon, mock } = ctx;
  const items = useMemo<PanelItem[]>(() => {
    const content = (id: WorkspacePanelId): ReactNode => {
      switch (id) {
        case 'sites':
          return sites ? (
            <SitePicker sites={sites} selectedId={selectedId} onSelect={onSelect} {...sitePicker} />
          ) : (
            <p className="ws-empty">The site list is still loading.</p>
          );
        case 'chart':
          return <ClearanceChart clock={clock} data={clearance} mock={mock} />;
        case 'method':
          return <MethodPanel site={activeSite} horizon={horizon} mock={mock} />;
      }
    };
    return WORKSPACE_PANELS.filter((p) => open.has(p.id)).map((p) => ({ id: p.id, width: p.width, content: content(p.id) }));
  }, [open, clock, clearance, sites, selectedId, onSelect, sitePicker, activeSite, horizon, mock]);

  return { open, toggle, items };
}
