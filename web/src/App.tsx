import { useEffect, useState } from 'react';
import { createClock } from './core/clock';
import type { Site } from './core/types';
import { createYearLoader, httpFetchYear } from './data/ephemerisYears';
import { fetchSites } from './data/sites';
import { MoonView } from './ui/MoonView/MoonView';

const DAY_MS = 86_400_000;
const WINDOW_START_MS = Date.now();
const WINDOW_END_MS = WINDOW_START_MS + 28 * DAY_MS;

// One clock for the app (CONTRACTS section 7), created outside React so StrictMode's
// double effects cannot dispose it. It starts at the current time and runs at 1 hour
// per second until the time controls (T3.6) take over.
const clock = createClock({
  windowStartMs: WINDOW_START_MS,
  windowEndMs: WINDOW_END_MS,
  speedSimSecPerRealSec: 3600,
  loop: true,
});

export function App() {
  const [sites, setSites] = useState<Site[] | null>(null);
  const [ephemerisReady, setEphemerisReady] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const base = import.meta.env.BASE_URL;
    createYearLoader(httpFetchYear(base))
      .ensureWindow(WINDOW_START_MS, WINDOW_END_MS)
      .then(() => {
        if (!alive) return;
        setEphemerisReady(true);
        clock.play();
      })
      .catch((err: Error) => alive && setDataError(`Sun and Earth positions could not be loaded: ${err.message}`));
    fetchSites(base)
      .then((list) => alive && setSites(list))
      .catch((err: Error) => alive && setDataError(err.message));
    return () => {
      alive = false;
    };
  }, []);

  return <MoonView clock={clock} sites={sites} ephemerisReady={ephemerisReady} dataError={dataError} />;
}
