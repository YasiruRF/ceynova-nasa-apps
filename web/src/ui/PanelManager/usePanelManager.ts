import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import {
  MOBILE_BREAKPOINT_PX,
  createInitialPanelState,
  panelReducer,
  type PanelConfig,
  type PanelPosition,
  type PanelSize,
  type ViewportSize,
} from './panelState';

export interface UsePanelManagerOptions {
  /** Initial panel definitions (position, title, collapse default). */
  panels: readonly PanelConfig[];
  /** Bottom px reserved for the timeline/scrubber so panels never cover it. */
  reservedBottom?: number;
  /** Starting z-index for the lowest floating panel. */
  baseZIndex?: number;
  /** Per panel: the lowest its top may go (clear of the header or readouts) and its real width. */
  layout?: Record<string, { minY?: number; width?: number }>;
}

function readViewport(): ViewportSize {
  if (typeof window === 'undefined') return { width: 1280, height: 800 };
  return { width: window.innerWidth, height: window.innerHeight };
}

function readIsMobile(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT_PX}px)`).matches;
}

/**
 * Manages floating panel positions, z-order, collapse state, and the <= 640 px
 * tabbed bottom sheet.
 */
export function usePanelManager({
  panels: configs,
  reservedBottom = 0,
  baseZIndex = 20,
  layout,
}: UsePanelManagerOptions) {
  const [state, dispatch] = useReducer(panelReducer, undefined, () =>
    createInitialPanelState(configs, readViewport(), reservedBottom),
  );
  const [isMobile, setIsMobile] = useState<boolean>(readIsMobile);
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const clampExtras = () => {
    const l = layoutRef.current;
    if (!l) return {};
    const minY: Record<string, number> = {};
    const sizes: Record<string, PanelSize> = {};
    for (const [id, v] of Object.entries(l)) {
      if (v.minY !== undefined) minY[id] = v.minY;
      if (v.width !== undefined) sizes[id] = { width: v.width, height: 200 };
    }
    return { minY, sizes };
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq =
      typeof window.matchMedia === 'function'
        ? window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT_PX}px)`)
        : null;

    const handleMedia = () => setIsMobile(mq ? mq.matches : readViewport().width <= MOBILE_BREAKPOINT_PX);
    const handleResize = () => {
      handleMedia();
      dispatch({ type: 'clampAll', viewport: readViewport(), reservedBottom, ...clampExtras() });
    };

    handleMedia();
    dispatch({ type: 'clampAll', viewport: readViewport(), reservedBottom, ...clampExtras() });
    mq?.addEventListener('change', handleMedia);
    window.addEventListener('resize', handleResize);
    return () => {
      mq?.removeEventListener('change', handleMedia);
      window.removeEventListener('resize', handleResize);
    };
  }, [reservedBottom, layout]);

  const focus = useCallback((id: string) => {
    dispatch({ type: 'focus', id });
  }, []);

  const move = useCallback(
    (id: string, position: PanelPosition, panelSize?: PanelSize, reservedOverride?: number) => {
      dispatch({
        type: 'move',
        id,
        position,
        panelSize,
        viewport: readViewport(),
        reservedBottom: reservedOverride ?? reservedBottom,
        minY: layoutRef.current?.[id]?.minY,
      });
    },
    [reservedBottom],
  );

  const toggle = useCallback((id: string) => {
    dispatch({ type: 'toggle', id });
  }, []);

  const selectTab = useCallback((id: string) => {
    dispatch({ type: 'selectTab', id });
  }, []);

  const setSheetOpen = useCallback((open: boolean) => {
    dispatch({ type: 'setSheetOpen', open });
  }, []);

  const toggleSheet = useCallback(() => {
    dispatch({ type: 'toggleSheet' });
  }, []);

  const getZIndex = useCallback(
    (id: string) => {
      const idx = state.zOrder.indexOf(id);
      return baseZIndex + (idx === -1 ? 0 : idx);
    },
    [baseZIndex, state.zOrder],
  );

  return {
    state,
    isMobile,
    reservedBottom,
    focus,
    move,
    toggle,
    selectTab,
    setSheetOpen,
    toggleSheet,
    getZIndex,
  };
}

export type PanelManagerController = ReturnType<typeof usePanelManager>;
