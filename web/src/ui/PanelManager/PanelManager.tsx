import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import '../components/components.css';
import { Inertia } from '../../gl/inertia';
import { smoothly } from '../smooth';
import './PanelManager.css';
import type { PanelManagerController } from './usePanelManager';

export interface PanelItem {
  id: string;
  /** Pixels this panel must leave free below it; defaults to the manager's own value. */
  reservedBottom?: number;
  content: ReactNode;
  /** Preferred width in px on desktop; capped to the viewport. */
  width?: number;
  /** Called when the user clicks the panel's close (×) button. */
  onClose?: () => void;
}

export interface PanelManagerProps {
  controller: PanelManagerController;
  items: readonly PanelItem[];
  /** Controls enter/exit visibility animation (defaults to true). */
  open?: boolean;
}

interface DragSession {
  id: string;
  pointerId: number;
  startClientX: number;
  startClientY: number;
  originX: number;
  originY: number;
  width: number;
  height: number;
}

/**
 * Panels that were just removed stay on screen for the length of their exit animation, so closing is as
 * smooth as opening and never pops. Returns those leaving panels (with their last content).
 */
const EXIT_MS = 360;
function useLeaving(items: readonly PanelItem[]): PanelItem[] {
  const [leaving, setLeaving] = useState<PanelItem[]>([]);
  const previous = useRef<readonly PanelItem[]>([]);
  useLayoutEffect(() => {
    const present = new Set(items.map((i) => i.id));
    const gone = previous.current.filter((p) => !present.has(p.id));
    previous.current = items;
    setLeaving((cur) => {
      const kept = cur.filter((c) => !present.has(c.id) && !gone.some((g) => g.id === c.id));
      return gone.length || kept.length !== cur.length ? [...kept, ...gone] : cur;
    });
    if (gone.length) {
      window.setTimeout(() => setLeaving((cur) => cur.filter((c) => !gone.some((g) => g === c))), EXIT_MS);
    }
  }, [items]);
  return leaving;
}

/**
 * Renders floating, draggable, z-ordered panels on desktop and a tabbed
 * bottom sheet above the scrubber safe zone at 640 px and below.
 */
export function PanelManager({ controller, items, open = true }: PanelManagerProps) {
  const { state, isMobile, reservedBottom, focus, move, toggle, selectTab, toggleSheet, getZIndex } =
    controller;
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const dragRef = useRef<DragSession | null>(null);
  // Momentum: after release the panel keeps gliding from its current (clamped) position.
  const live = useRef({ state, move, items });
  live.current = { state, move, items };
  const glide = useRef<{ id: string; width: number; height: number; lastX: number; lastY: number } | null>(null);
  const inertia = useRef<Inertia | null>(null);
  if (!inertia.current) {
    inertia.current = new Inertia((dx, dy) => {
      const g = glide.current;
      const cur = g && live.current.state.panels[g.id];
      if (!g || !cur) return;
      live.current.move(
        g.id,
        { x: cur.x + dx, y: cur.y + dy },
        { width: g.width, height: g.height },
        live.current.items.find((i) => i.id === g.id)?.reservedBottom,
      );
    });
  }
  useEffect(() => () => inertia.current?.cancel(), []);
  const panelRefs = useRef<Record<string, HTMLElement | null>>({});
  const leaving = useLeaving(items);

  // On a phone the tab bar scrolls sideways; keep the selected tab in view when it changes.
  const activeTab = state.activeTab;
  useEffect(() => {
    if (!isMobile) return;
    document.querySelector('.cn-sheet__tab[aria-selected="true"]')?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  }, [isMobile, activeTab, state.sheetOpen]);

  const layerStyle = {
    '--cn-reserved-bottom': `${reservedBottom}px`,
  } as CSSProperties;

  if (isMobile) {
    const activeId = state.activeTab ?? items[0]?.id ?? null;
    const activeItem = items.find((item) => item.id === activeId);
    const activeRecord = activeId ? state.panels[activeId] : undefined;

    return (
      <aside
        className="cn-sheet"
        data-open={state.sheetOpen}
        data-visible={open}
        aria-hidden={!open}
        style={layerStyle}
        aria-label="Panels"
      >
        <div className="cn-sheet__bar">
          <div className="cn-sheet__tabs" role="tablist" aria-label="Panel tabs">
            {items.map((item) => {
              const record = state.panels[item.id];
              if (!record) return null;
              const selected = item.id === activeId && state.sheetOpen;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  className="cn-sheet__tab"
                  aria-selected={selected}
                  onClick={() => smoothly(() => selectTab(item.id))}
                >
                  {record.title}
                </button>
              );
            })}
          </div>
          <div className="cn-panel__actions">
            {activeItem?.onClose && (
              <button
                type="button"
                className="cn-sheet__toggle"
                aria-label={`Close ${activeRecord?.title ?? 'panel'}`}
                onClick={() => smoothly(() => activeItem.onClose?.())}
              >
                ×
              </button>
            )}
            <button
              type="button"
              className="cn-sheet__toggle"
              aria-expanded={state.sheetOpen}
              aria-label={state.sheetOpen ? 'Collapse panel sheet' : 'Expand panel sheet'}
              onClick={() => smoothly(toggleSheet)}
            >
              {state.sheetOpen ? '–' : '+'}
            </button>
          </div>
        </div>

        {activeItem && activeRecord && (
          <div className="cn-sheet__body" role="tabpanel" aria-label={activeRecord.title}>
            {activeItem.content}
          </div>
        )}
      </aside>
    );
  }

  const handleHeaderPointerDown = (id: string, e: PointerEvent<HTMLElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if ((e.target as HTMLElement).closest('button')) return;

    const record = state.panels[id];
    const panelEl = panelRefs.current[id];
    if (!record || !panelEl) return;

    focus(id);
    inertia.current?.cancel();
    const rect = panelEl.getBoundingClientRect();
    dragRef.current = {
      id,
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originX: record.x,
      originY: record.y,
      width: rect.width,
      height: rect.height,
    };
    glide.current = { id, width: rect.width, height: rect.height, lastX: e.clientX, lastY: e.clientY };
    setDraggingId(id);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleHeaderPointerMove = (id: string, e: PointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.id !== id || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startClientX;
    const dy = e.clientY - drag.startClientY;
    const g = glide.current;
    if (g) {
      inertia.current?.track(e.clientX - g.lastX, e.clientY - g.lastY, performance.now());
      g.lastX = e.clientX;
      g.lastY = e.clientY;
    }
    move(
      id,
      { x: drag.originX + dx, y: drag.originY + dy },
      { width: drag.width, height: drag.height },
      items.find((i) => i.id === id)?.reservedBottom,
    );
  };

  const endDrag = (id: string, e: PointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.id !== id || drag.pointerId !== e.pointerId) return;
    dragRef.current = null;
    setDraggingId(null);
    inertia.current?.release(performance.now());
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  return (
    <div className="cn-panel-layer" data-open={open} aria-hidden={!open} style={layerStyle}>
      {[...items, ...leaving.filter((l) => !items.some((i) => i.id === l.id))].map((item) => {
        const record = state.panels[item.id];
        if (!record) return null;
        const exiting = !items.some((i) => i.id === item.id);
        // Never taller than the free space below the panel's own top edge, so it is only as small as it must be.
        const room = item.reservedBottom ?? reservedBottom;
        return (
          <section
            key={item.id}
            ref={(el) => {
              panelRefs.current[item.id] = el;
            }}
            className="cn-floating-panel"
            data-collapsed={record.collapsed}
            data-dragging={draggingId === item.id}
            data-exiting={exiting}
            aria-hidden={exiting}
            style={{
              maxHeight: `calc(100dvh - ${room}px - ${Math.round(record.y)}px - 8px)`,
              transform: `translate3d(${record.x}px, ${record.y}px, 0)`,
              viewTransitionName: `panel-${item.id}`,
              width: item.width ? `min(${item.width}px, calc(100vw - 16px))` : undefined,
              zIndex: getZIndex(item.id),
            }}
            onPointerDown={() => focus(item.id)}
          >
            <header
              className="cn-floating-panel__header"
              onPointerDown={(e) => handleHeaderPointerDown(item.id, e)}
              onPointerMove={(e) => handleHeaderPointerMove(item.id, e)}
              onPointerUp={(e) => endDrag(item.id, e)}
              onPointerCancel={(e) => endDrag(item.id, e)}
            >
              <h2 className="cn-floating-panel__title">{record.title}</h2>
              <div className="cn-panel__actions">
                <button
                  type="button"
                  className="cn-panel__toggle"
                  aria-expanded={!record.collapsed}
                  aria-label={record.collapsed ? `Expand ${record.title}` : `Collapse ${record.title}`}
                  onClick={() => smoothly(() => toggle(item.id))}
                >
                  {record.collapsed ? '+' : '–'}
                </button>
                {item.onClose && (
                  <button
                    type="button"
                    className="cn-panel__toggle"
                    aria-label={`Close ${record.title}`}
                    onClick={() => smoothly(() => item.onClose?.())}
                  >
                    ×
                  </button>
                )}
              </div>
            </header>
            <div className="cn-floating-panel__body">{item.content}</div>
          </section>
        );
      })}
    </div>
  );
}
