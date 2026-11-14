import { useEffect, useState, type RefObject } from 'react';
import { MOBILE_BREAKPOINT_PX } from './PanelManager';

/**
 * How much room panels must leave at the bottom (T4.8), measured from what is really there instead of guessed.
 *
 * - On a phone the bottom sheet clears the time controls and the open timeline: one value for both.
 * - On a desktop the left panels clear the timeline and the full-width bar, while the right panels clear only
 *   the bar and the imagery credit. The timeline (and its table) lives on the left, so opening it must not
 *   squeeze the panels on the right.
 */
export interface Reserve {
  left: number;
  right: number;
}

export function measureReserve(viewportHeight: number, tops: number[], gapPx = 8): number {
  if (tops.length === 0) return 0;
  return Math.max(0, Math.ceil(viewportHeight - Math.min(...tops) + gapPx));
}

const visible = (el: HTMLElement): boolean => {
  const r = el.getBoundingClientRect();
  return r.height > 0 && r.width > 0 && getComputedStyle(el).visibility !== 'hidden';
};

export function useDockReserve(root: RefObject<HTMLElement | null>, fallback: Reserve, watch: unknown): Reserve {
  const [reserve, setReserve] = useState<Reserve>(fallback);
  const { left: fl, right: fr } = fallback;

  useEffect(() => {
    const el = root.current;
    if (!el || typeof window.matchMedia !== 'function') {
      setReserve({ left: fl, right: fr });
      return;
    }
    const mq = window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT_PX}px)`);
    const all = (sel: string) => [...el.querySelectorAll<HTMLElement>(sel)];
    const topsOf = (sel: string) => all(sel).filter(visible).map((t) => t.getBoundingClientRect().top);
    const update = () => {
      const vh = window.innerHeight;
      let next: Reserve;
      if (mq.matches) {
        const tops = topsOf('.tc, .tl[data-open="true"]');
        const v = tops.length ? measureReserve(vh, tops) : fl;
        next = { left: v, right: v };
      } else {
        const left = topsOf('.tl[data-open="true"], .tc[data-bar="true"]');
        const right = topsOf('.tc, .mv-credit');
        next = { left: left.length ? measureReserve(vh, left) : fl, right: right.length ? measureReserve(vh, right) : fr };
      }
      setReserve((prev) => (prev.left === next.left && prev.right === next.right ? prev : next));
    };
    update();
    const ro = new ResizeObserver(update);
    const watchAll = () => all('.tc, .tl, .mv-credit').forEach((t) => ro.observe(t));
    watchAll();
    // The dock and the timeline mount and change attributes after the scene is entered.
    let settle = 0;
    const mo = new MutationObserver(() => {
      ro.disconnect();
      watchAll();
      update();
      // Measure again once the layout motion has finished, so a half-way position is never kept.
      window.clearTimeout(settle);
      settle = window.setTimeout(update, 900);
    });
    mo.observe(el, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-bar', 'data-open'] });
    window.addEventListener('resize', update);
    mq.addEventListener('change', update);
    return () => {
      ro.disconnect();
      mo.disconnect();
      window.clearTimeout(settle);
      window.removeEventListener('resize', update);
      mq.removeEventListener('change', update);
    };
  }, [root, fl, fr, watch]);

  return reserve;
}
