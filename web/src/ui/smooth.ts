import { flushSync } from 'react-dom';

/**
 * Runs a UI state change inside a browser view transition, so elements that move, resize, appear or
 * disappear glide between their old and new look instead of snapping (the dock growing into a bar, a panel
 * sliding in or out, the hint line fading away). Elements opt in with a `view-transition-name` in CSS.
 *
 * Where the browser has no view transitions, or the user asks for reduced motion, the change simply
 * happens. Nothing else in the app depends on this.
 */
export function smoothly(update: () => void): void {
  type Transition = { ready: Promise<void>; finished: Promise<void>; updateCallbackDone: Promise<void> };
  const doc = document as Document & { startViewTransition?: (cb: () => void) => Transition };
  const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!doc.startViewTransition || reduce) {
    update();
    return;
  }
  try {
    const t = doc.startViewTransition(() => flushSync(update));
    // A transition that is replaced by a newer one is skipped; that is normal, so its promises must not throw.
    for (const p of [t.ready, t.finished, t.updateCallbackDone]) p.catch(() => undefined);
  } catch {
    update();
  }
}
