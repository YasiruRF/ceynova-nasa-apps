/** Browser wiring for the science store: a small worker pool and a React hook. */
import { useSyncExternalStore } from 'react';
import { startIntervalsWorker, type IntervalsClient } from '../worker/client';
import { createScienceStore, type ScienceStore } from './science';

let store: ScienceStore | null = null;

/** The app's one science store. Workers start on first use. */
export function scienceStore(): ScienceStore {
  if (store) return store;
  const base = import.meta.env.BASE_URL;
  const size = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1));
  const pool: IntervalsClient[] = [];
  let next = 0;
  const client = () => (pool[next++ % size] ??= startIntervalsWorker());
  store = createScienceStore({
    compute: async (scenario, horizon, marginDeg, observer, body) => {
      const res = await client().intervals(scenario, horizon, marginDeg, observer, [body]);
      const out = res.results[body];
      if (!out) throw new Error('The worker returned no intervals.');
      return out;
    },
    fetchHorizonJson: async (siteId, landerClass) => {
      const res = await fetch(`${base}horizon/${siteId}_${landerClass}.json`);
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
  });
  return store;
}

/** Re-renders the caller whenever a horizon or a result arrives. */
export function useScience(): ScienceStore {
  const s = scienceStore();
  useSyncExternalStore(s.subscribe, s.version, s.version);
  return s;
}
