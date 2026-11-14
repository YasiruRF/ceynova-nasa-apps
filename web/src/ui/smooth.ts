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
  const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
  const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!doc.startViewTransition || reduce) {
    update();
    return;
  }
  try {
    doc.startViewTransition(() => flushSync(update));
  } catch {
    update();
  }
}
