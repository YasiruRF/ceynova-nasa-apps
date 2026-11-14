import { useEffect, useMemo, useState } from 'react';
import { MARGIN_DEG } from './core/config';
import { createClock } from './core/clock';
import type { Site } from './core/types';
import { createYearLoader, httpFetchYear } from './data/ephemerisYears';
import { fetchSites } from './data/sites';
import { bothIntervals, mockAllEvents, mockEventFinder, mockIntervals } from './mock';
import { ClearanceChart } from './ui/ClearanceChart';
import { MoonView } from './ui/MoonView/MoonView';
import { TimeControls } from './ui/TimeControls';
import { Timeline, type TimelineData } from './ui/Timeline';

const DAY_MS = 86_400_000;
const WINDOW_START_MS = Date.now();
const WINDOW_END_MS = WINDOW_START_MS + 28 * DAY_MS;

// One clock for the app (CONTRACTS section 7), created outside React so StrictMode's
// double effects cannot dispose it. It starts at the current time and runs at 1 hour
// per second until the user changes it with the time controls.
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
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [entered, setEntered] = useState(false);
  const [showTimeline, setShowTimeline] = useState(false);
  const [timelineTableOpen, setTimelineTableOpen] = useState(false);
  const [showClearance, setShowClearance] = useState(false);

  // "Step to next event" needs a site. Until T2.3 and T2.4 land it runs on the mock
  // science layer (T3.0) and the controls show the Mock data badge.
  const selected = sites?.find((s) => s.id === selectedId) ?? null;
  useEffect(() => {
    clock.setEventFinder(
      selected
        ? mockEventFinder(
            { siteId: selected.id, landerClass: 'medium', marginDeg: MARGIN_DEG[selected.tier] },
            WINDOW_START_MS,
            WINDOW_END_MS,
          )
        : null,
    );
  }, [selected]);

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

  // MOCK intervals for the selected site (T3.0), until core/visibility.ts (T2.3) exists.
  const timeline = useMemo<TimelineData | null>(() => {
    if (!selected) return null;
    const scenario = {
      siteId: selected.id,
      landerClass: 'medium' as const,
      startMs: WINDOW_START_MS,
      durationMs: WINDOW_END_MS - WINDOW_START_MS,
    };
    const sun = mockIntervals('sun', scenario, MARGIN_DEG[selected.tier]);
    const earth = mockIntervals('earth', scenario, MARGIN_DEG[selected.tier]);
    return {
      startMs: WINDOW_START_MS,
      endMs: WINDOW_END_MS,
      rows: { sun, earth, both: bothIntervals(sun, earth) },
      events: [
        ...mockAllEvents(sun).map((e) => ({ ...e, row: 'sun' as const })),
        ...mockAllEvents(earth).map((e) => ({ ...e, row: 'earth' as const })),
      ],
    };
  }, [selected]);

  // Scenario for the clearance chart (T3.4). Same window as the timeline.
  const clearanceScenario = selected
    ? {
        siteId: selected.id,
        landerClass: 'medium' as const,
        startMs: WINDOW_START_MS,
        durationMs: WINDOW_END_MS - WINDOW_START_MS,
      }
    : null;

  return (
      <MoonView
        clock={clock}
        sites={sites}
        ephemerisReady={ephemerisReady}
        dataError={dataError}
        selectedId={selectedId}
        onSelect={setSelectedId}
        entered={entered}
        onEnter={() => setEntered(true)}
        showTimeline={showTimeline}
        onToggleTimeline={() => setShowTimeline((v) => !v)}
        timelineTableOpen={timelineTableOpen}
        showClearance={showClearance}
        onToggleClearance={() => setShowClearance((v) => !v)}
      >
        <Timeline clock={clock} data={timeline} mock open={showTimeline} onTableChange={setTimelineTableOpen} />
        <ClearanceChart
          clock={clock}
          scenario={clearanceScenario}
          marginDeg={selected ? MARGIN_DEG[selected.tier] : 0.5}
          mock
          open={showClearance}
        />
        <TimeControls clock={clock} eventsAreMock />
      </MoonView>
  );
}
