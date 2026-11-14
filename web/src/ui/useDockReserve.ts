import { useEffect, useState, type RefObject } from 'react';
import { MOBILE_BREAKPOINT_PX } from './PanelManager';

/**
 * Pixels the bottom sheet must leave free on a phone (T4.8): the measured height of the time controls and,
 * when it is open, the timeline above them. On wider screens the panels float and `fallbackPx` is used.
 * Measured, not guessed, because the dock grows when its buttons wrap at 360 px.
 */
export function measureReserve(viewportHeight: number, tops: number[], gapPx = 8): number {
  if (tops.length === 0) return 0;
  return Math.max(0, Math.ceil(viewportHeight - Math.min(...tops) + gapPx));
}

export function useDockReserve(root: RefObject<HTMLElement | null>, fallbackPx: number, watch: unknown): number {
  const [px, setPx] = useState(fallbackPx);

  useEffect(() => {
    const el = root.current;
    if (!el || typeof window.matchMedia !== 'function') {
      setPx(fallbackPx);
      return;
    }
    const mq = window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT_PX}px)`);
    const targets = () => [...el.querySelectorAll<HTMLElement>('.tc, .tl[data-open="true"]')];
    const update = () => {
      if (!mq.matches) return setPx(fallbackPx);
      const tops = targets().map((t) => t.getBoundingClientRect().top);
      setPx(tops.length ? measureReserve(window.innerHeight, tops) : fallbackPx);
    };
    update();
    const ro = new ResizeObserver(update);
    targets().forEach((t) => ro.observe(t));
    // The dock mounts after the scene is entered, so look again when children appear.
    const mo = new MutationObserver(() => {
      ro.disconnect();
      targets().forEach((t) => ro.observe(t));
      update();
    });
    mo.observe(el, { childList: true, subtree: true });
    window.addEventListener('resize', update);
    mq.addEventListener('change', update);
    return () => {
      ro.disconnect();
      mo.disconnect();
      window.removeEventListener('resize', update);
      mq.removeEventListener('change', update);
    };
  }, [root, fallbackPx, watch]);

  return px;
}
