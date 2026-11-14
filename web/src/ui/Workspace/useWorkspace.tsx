import { useCallback, useMemo, useState, type ReactNode } from 'react';
import type { Site } from '../../core/types';
import type { PanelItem } from '../PanelManager';
import { SitePicker, type SitePickerProps } from '../SitePicker/SitePicker';
import { WORKSPACE_PANELS, type WorkspaceBinding, type WorkspacePanelId } from './workspace';

/** Everything the workspace panels read. Grows with each panel; App owns the state. */
export interface WorkspaceContext {
  sites: Site[] | null;
  selectedId: string | null;
  onSelect: (id: string) => void;
  sitePicker: Pick<SitePickerProps, 'onCustom' | 'custom'>;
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

  const { sites, selectedId, onSelect, sitePicker } = ctx;
  const items = useMemo<PanelItem[]>(() => {
    const content = (id: WorkspacePanelId): ReactNode => {
      switch (id) {
        case 'sites':
          return sites ? (
            <SitePicker sites={sites} selectedId={selectedId} onSelect={onSelect} {...sitePicker} />
          ) : (
            <p className="ws-empty">The site list is still loading.</p>
          );
      }
    };
    return WORKSPACE_PANELS.filter((p) => open.has(p.id)).map((p) => ({ id: p.id, width: p.width, content: content(p.id) }));
  }, [open, sites, selectedId, onSelect, sitePicker]);

  return { open, toggle, items };
}
