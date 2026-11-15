import { useSyncExternalStore } from 'react';

/** An interval the answer wants the timeline to point at ("Show me why"). A tiny store so no props are threaded. */
export interface Highlight { startMs: number; endMs: number }
let current: Highlight | null = null;
const subs = new Set<() => void>();

export function setHighlight(h: Highlight | null): void {
  current = h;
  subs.forEach((f) => f());
}
export function useHighlight(): Highlight | null {
  return useSyncExternalStore((f) => (subs.add(f), () => void subs.delete(f)), () => current);
}
