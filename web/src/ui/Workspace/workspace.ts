import type { PanelItem } from '../PanelManager';

/**
 * The workspace panels that sit beside the selected-site card (T3.4 to T3.10). The Moon view shows one
 * nav button per entry and floats the open ones through the panel manager (a tabbed sheet on phones).
 */
export const WORKSPACE_PANELS = [
  { id: 'sites', title: 'Sites', nav: 'Sites', width: 340 },
  { id: 'companion', title: '2D view', nav: '2D view', width: 320 },
  { id: 'readouts', title: 'Metrics', nav: 'Metrics', width: 360 },
  { id: 'chart', title: 'Clearance', nav: 'Clearance', width: 380 },
  { id: 'compare', title: 'Compare', nav: 'Compare', width: 400 },
  { id: 'method', title: 'Method and sources', nav: 'Method', width: 380 },
] as const;

export type WorkspacePanelId = (typeof WORKSPACE_PANELS)[number]['id'];

export interface WorkspaceBinding {
  /** Ids of the panels the user has opened. */
  open: ReadonlySet<string>;
  toggle: (id: string) => void;
  /** Contents of the open panels, in WORKSPACE_PANELS order. */
  items: PanelItem[];
}
