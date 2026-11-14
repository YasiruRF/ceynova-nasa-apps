export interface PanelPosition {
  x: number;
  y: number;
}

export interface ViewportSize {
  width: number;
  height: number;
}

export interface PanelSize {
  width: number;
  height: number;
}

export interface PanelConfig {
  id: string;
  title: string;
  defaultPosition: PanelPosition;
  defaultCollapsed?: boolean;
}

export interface PanelRecord {
  id: string;
  title: string;
  x: number;
  y: number;
  collapsed: boolean;
}

export interface PanelManagerState {
  panels: Record<string, PanelRecord>;
  zOrder: string[];
  activeTab: string | null;
  sheetOpen: boolean;
}

export const MOBILE_BREAKPOINT_PX = 640;
export const DEFAULT_EDGE_MARGIN = 8;
export const DEFAULT_PANEL_SIZE: PanelSize = { width: 320, height: 200 };
export const MIN_HEADER_HEIGHT = 44;
/** With a layout supplied, only this much of a panel must fit; the rest scrolls inside it. */
export const MIN_FIT_HEIGHT = 140;

/** Move `id` to the top of `zOrder` without mutating the input array. */
export function bringToFront(zOrder: readonly string[], id: string): string[] {
  const without = zOrder.filter((item) => item !== id);
  return [...without, id];
}

export interface ClampOptions {
  minY?: number;
  fitHeight?: number;
}

/**
 * Clamp a floating panel position so it stays inside the viewport and above
 * the bottom scrubber safe zone (`reservedBottom`).
 */
export function clampPanelPosition(
  pos: PanelPosition,
  panelSize: PanelSize,
  viewport: ViewportSize,
  reservedBottom = 0,
  edgeMargin = DEFAULT_EDGE_MARGIN,
  opts: ClampOptions = {},
): PanelPosition {
  const usableWidth = Math.max(panelSize.width, viewport.width);
  const maxX = Math.max(edgeMargin, usableWidth - panelSize.width - edgeMargin);
  // `fitHeight` is how much of the panel must stay visible (the panel scrolls inside the rest), so a tall
  // panel is never pushed up over the header just because the bottom is crowded. `minY` is the lowest the
  // panel's top may go up to: the header or the readouts above it.
  const minY = opts.minY ?? edgeMargin;
  const safeHeight = Math.max(MIN_HEADER_HEIGHT, opts.fitHeight ?? panelSize.height);
  const availableBottom = viewport.height - Math.max(0, reservedBottom) - edgeMargin;
  const maxY = Math.max(minY, availableBottom - safeHeight);

  return {
    x: Math.min(Math.max(pos.x, edgeMargin), maxX),
    y: Math.min(Math.max(pos.y, minY), maxY),
  };
}

/** Create initial state from an ordered list of panel configs. */
export function createInitialPanelState(
  configs: readonly PanelConfig[],
  viewport?: ViewportSize,
  reservedBottom = 0,
): PanelManagerState {
  const panels: Record<string, PanelRecord> = {};
  const zOrder: string[] = [];

  for (const cfg of configs) {
    const pos = viewport
      ? clampPanelPosition(cfg.defaultPosition, DEFAULT_PANEL_SIZE, viewport, reservedBottom)
      : cfg.defaultPosition;
    panels[cfg.id] = {
      id: cfg.id,
      title: cfg.title,
      x: pos.x,
      y: pos.y,
      collapsed: Boolean(cfg.defaultCollapsed),
    };
    zOrder.push(cfg.id);
  }

  return {
    panels,
    zOrder,
    activeTab: configs[0]?.id ?? null,
    sheetOpen: false,
  };
}

export type PanelAction =
  | { type: 'focus'; id: string }
  | {
      type: 'move';
      id: string;
      position: PanelPosition;
      panelSize?: PanelSize;
      viewport?: ViewportSize;
      reservedBottom?: number;
      minY?: number;
    }
  | { type: 'toggle'; id: string }
  | { type: 'selectTab'; id: string }
  | { type: 'setSheetOpen'; open: boolean }
  | { type: 'toggleSheet' }
  | {
      type: 'clampAll';
      viewport: ViewportSize;
      reservedBottom?: number;
      sizes?: Record<string, PanelSize>;
      minY?: Record<string, number>;
    };

export function panelReducer(state: PanelManagerState, action: PanelAction): PanelManagerState {
  switch (action.type) {
    case 'focus': {
      if (!state.panels[action.id]) return state;
      const top = state.zOrder[state.zOrder.length - 1];
      if (top === action.id) return state;
      return {
        ...state,
        zOrder: bringToFront(state.zOrder, action.id),
      };
    }

    case 'move': {
      const panel = state.panels[action.id];
      if (!panel) return state;
      const nextPos = action.viewport
        ? clampPanelPosition(
            action.position,
            action.panelSize ?? DEFAULT_PANEL_SIZE,
            action.viewport,
            action.reservedBottom ?? 0,
            DEFAULT_EDGE_MARGIN,
            { minY: action.minY, fitHeight: action.minY === undefined ? undefined : MIN_FIT_HEIGHT },
          )
        : action.position;
      if (nextPos.x === panel.x && nextPos.y === panel.y) return state;
      return {
        ...state,
        panels: {
          ...state.panels,
          [action.id]: { ...panel, x: nextPos.x, y: nextPos.y },
        },
      };
    }

    case 'toggle': {
      const panel = state.panels[action.id];
      if (!panel) return state;
      const nextCollapsed = !panel.collapsed;
      return {
        ...state,
        panels: {
          ...state.panels,
          [action.id]: { ...panel, collapsed: nextCollapsed },
        },
        zOrder: nextCollapsed ? state.zOrder : bringToFront(state.zOrder, action.id),
      };
    }

    case 'selectTab': {
      if (!state.panels[action.id]) return state;
      const isSame = state.activeTab === action.id;
      return {
        ...state,
        activeTab: action.id,
        sheetOpen: isSame ? !state.sheetOpen : true,
      };
    }

    case 'setSheetOpen':
      if (state.sheetOpen === action.open) return state;
      return { ...state, sheetOpen: action.open };

    case 'toggleSheet':
      return { ...state, sheetOpen: !state.sheetOpen };

    case 'clampAll': {
      let changed = false;
      const nextPanels: Record<string, PanelRecord> = {};
      for (const [id, panel] of Object.entries(state.panels)) {
        const size = action.sizes?.[id] ?? DEFAULT_PANEL_SIZE;
        const clamped = clampPanelPosition(
          { x: panel.x, y: panel.y },
          size,
          action.viewport,
          action.reservedBottom ?? 0,
          DEFAULT_EDGE_MARGIN,
          { minY: action.minY?.[id], fitHeight: action.minY?.[id] === undefined ? undefined : MIN_FIT_HEIGHT },
        );
        if (clamped.x !== panel.x || clamped.y !== panel.y) {
          changed = true;
          nextPanels[id] = { ...panel, x: clamped.x, y: clamped.y };
        } else {
          nextPanels[id] = panel;
        }
      }
      return changed ? { ...state, panels: nextPanels } : state;
    }
  }
}
