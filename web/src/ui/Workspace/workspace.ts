import type { PanelItem } from '../PanelManager';

/**
 * The workspace panels that sit beside the selected-site card (T3.4 to T3.10). The Moon view shows one
 * nav button per entry and floats the open ones through the panel manager (a tabbed sheet on phones).
 */
export const WORKSPACE_PANELS = [
  { id: 'evaluate', title: 'Evaluate', nav: 'Evaluate', width: 400 },
  // The planner page (Plan tab): the working panel on the left, the answer on the right.
  { id: 'pagemain', title: 'Mission planner', nav: 'Plan', width: 460 },
  { id: 'advisor', title: 'Where to land', nav: 'Where to land', width: 420 },
  // The mission summary: opens beside the planner and the advisor when the planner's last step is finished.
  { id: 'summary', title: 'Mission summary', nav: 'Summary', width: 380 },
  { id: 'sites', title: 'Sites', nav: 'Sites', width: 340 },
  { id: 'companion', title: '2D view', nav: '2D view', width: 320 },
  { id: 'readouts', title: 'Metrics', nav: 'Metrics', width: 360 },
  { id: 'chart', title: 'Clearance', nav: 'Clearance', width: 380 },
  { id: 'compare', title: 'Compare', nav: 'Compare', width: 400 },
  { id: 'skypath', title: 'Sky path', nav: 'Sky path', width: 400 },
  { id: 'find', title: 'Find sites', nav: 'Find sites', width: 360 },
  { id: 'date', title: 'Date and window', nav: 'Date', width: 340 },
  { id: 'power', title: 'Illustrative solar input', nav: 'Power', width: 360 },
  { id: 'method', title: 'Method and sources', nav: 'Method', width: 380 },
  { id: 'learn', title: 'Learn', nav: 'Learn', width: 360 },
] as const;

export type WorkspacePanelId = (typeof WORKSPACE_PANELS)[number]['id'];

/** Screens of the guided journey. The first four are the spine; the rest are side trips that return to the answer. */
export const JOURNEY_SCREENS = ['where', 'date', 'answer', 'brief', 'compare', 'dates', 'meaning', 'calc', 'find', 'learn', 'slip', 'plan', 'advisor', 'psummary'] as const;
/** The plan route (we choose the site from your limits) uses these screens; every other screen is the pick route. */
export const PLAN_SCREENS: readonly string[] = ['plan', 'advisor', 'psummary'];
export type JourneyScreen = (typeof JOURNEY_SCREENS)[number];

export interface WorkspaceBinding {
  /** Which way the guide is being walked: you pick the site, or the planner picks it from your limits. */
  route: 'pick' | 'plan';
  /** True once the planner has a summary to show. */
  hasSummary: boolean;
  summaryOpen: boolean;
  /** Current journey screen, or null when the Moon is shown alone. */
  screen: JourneyScreen | null;
  setScreen: (s: JourneyScreen | null) => void;
  /** Content of any panel or journey screen by id. */
  render: (id: string) => import('react').ReactNode;
  /** Ids of the panels the user has opened. */
  open: ReadonlySet<string>;
  toggle: (id: string) => void;
  /** Simple hides the specialist panels (2D view, Power) from the menu; Science lists them. */
  detail: 'simple' | 'science';
  setDetail: (d: 'simple' | 'science') => void;
  /** Opens one panel on its own (closing any other). */
  show: (id: string) => void;
  /** The planner page: a separate mode where Plan, Evaluate, Compare and More work side by side with the answer. */
  planPage: boolean;
  enterPlan: () => void;
  exitPlan: () => void;
  /** Which tool fills the left panel on the planner page: plan, evaluate, compare or a More panel id. */
  pageTab: string;
  setPageTab: (t: string) => void;
  /** Contents of the open panels, in WORKSPACE_PANELS order. */
  items: PanelItem[];
  /** The panels offered in the header for the current mode. */
  panels: ReadonlyArray<(typeof WORKSPACE_PANELS)[number]>;
}
