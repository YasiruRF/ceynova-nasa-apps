/// <reference lib="webworker" />
/**
 * Web Worker entry: heavy interval maths runs here so rendering stays smooth (Part05, Part09).
 * Loads ephemeris years on demand from `<VITE_DATA_BASE_URL>/ephemeris/<year>.bin`.
 *
 * `intervals` is null until core/visibility.ts (T2.3) is merged; then import it here and pass it in.
 */

import { DATA_BASE_URL } from '../data/dataBase';
import { createYearLoader, httpFetchYear } from '../data/ephemerisYears';
import { createHandler } from './handler';
import type { WorkerRequest } from './protocol';

const scope = self as unknown as DedicatedWorkerGlobalScope;

const handle = createHandler({
  loader: createYearLoader(httpFetchYear(`${DATA_BASE_URL}/`)),
  intervals: null,
});

scope.onmessage = async (ev: MessageEvent<WorkerRequest>) => {
  scope.postMessage(await handle(ev.data));
};
