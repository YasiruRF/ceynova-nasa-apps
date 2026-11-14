/**
 * React access to the clock store (T2.5, CONTRACTS section 7).
 *
 * - `useClock(clock)` is for panels. It re-renders at most about 10 times per second during
 *   playback or scrubbing, because the store only tells panels about time changes that often.
 * - `useClockFrame(clock, cb)` is for the renderer and canvas cursors. `cb` runs every animation
 *   frame outside React; nothing re-renders.
 */

import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { ClockState, ClockStore } from '../core/clock';

export function useClock(clock: ClockStore): ClockState {
  return useSyncExternalStore(clock.subscribe, clock.getState, clock.getState);
}

export function useClockFrame(clock: ClockStore, cb: (tMs: number) => void): void {
  const ref = useRef(cb);
  ref.current = cb;
  useEffect(() => clock.subscribeFrame((t) => ref.current(t)), [clock]);
}
