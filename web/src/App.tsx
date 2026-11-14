import { useCallback, useEffect, useMemo, useState } from 'react';
import { MARGIN_DEG } from './core/config';
import { createClock } from './core/clock';
import type { HorizonProfile, Site } from './core/types';
import { createYearLoader, httpFetchYear } from './data/ephemerisYears';
import { fetchHorizon } from './data/horizon';
import { fetchSites } from './data/sites';
import { profileOutcomes } from './ui/SitePicker/outcomes';
import { CUSTOM_ID, resolveCustomSite, type CustomSiteResult } from './ui/SitePicker/customSite';
import { mockClearanceData } from './ui/ClearanceChart/mockData';
import { useWorkspace } from './ui/Workspace/useWorkspace';
import { smoothly } from './ui/smooth';
import './ui/smooth.css';
import { EXAMPLE_PROFILES, bothIntervals, mockAllEvents, mockEventFinder, mockIntervals, mockMetrics } from './mock';
import { MoonView } from './ui/MoonView/MoonView';
import { SiteView } from './ui/SiteView/SiteView';
import { TimeControls } from './ui/TimeControls/TimeControls';
import { Timeline } from './ui/Timeline/Timeline';
import type { TimelineData } from './ui/Timeline/timelineLayout';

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
  const [catalogue, setCatalogue] = useState<Site[] | null>(null);
  const [customState, setCustomState] = useState<{ status: 'idle' | 'loading' | 'done'; result: CustomSiteResult | null }>({
    status: 'idle',
    result: null,
  });
  const [ephemerisReady, setEphemerisReady] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [entered, setEntered] = useState(false);
  const [scale, setScale] = useState<'moon' | 'site'>('moon');
  const [systemScale, setSystemScale] = useState(false);
  const [horizon, setHorizon] = useState<HorizonProfile | null>(null);
  const [horizonLoading, setHorizonLoading] = useState(false);
  const [showTimeline, setShowTimeline] = useState(false);
  const [timelineTableOpen, setTimelineTableOpen] = useState(false);

  // "Step to next event" needs a site. Until T2.3 and T2.4 land it runs on the mock
  // science layer (T3.0) and the controls show the Mock data badge.
  // The custom point (T3.9) joins the catalogue so it gets a pin, a tier badge and a timeline like any site.
  const sites = useMemo(
    () => (catalogue ? (customState.result ? [...catalogue, customState.result.site] : catalogue) : null),
    [catalogue, customState.result],
  );
  const selected = sites?.find((s) => s.id === selectedId) ?? null;
  const activeSite = selected ?? sites?.[0] ?? null;

  useEffect(() => {
    if (scale !== 'site' || !activeSite) return;
    if (activeSite.id === CUSTOM_ID) {
      // A custom terrain point already carries the profile the backend computed; geometric has none.
      setHorizon(customState.result?.profile ?? null);
      setHorizonLoading(false);
      return;
    }
    if (activeSite.tier === 'geometric') {
      setHorizon(null);
      setHorizonLoading(false);
      return;
    }
    let alive = true;
    setHorizonLoading(true);
    fetchHorizon(import.meta.env.BASE_URL, { site: activeSite, landerClass: 'medium', observerHeightM: 2 })
      .then((profile) => {
        if (!alive) return;
        setHorizon(profile);
        setHorizonLoading(false);
      })
      .catch(() => {
        if (!alive) return;
        setHorizon(null);
        setHorizonLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [scale, activeSite, customState.result]);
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
      .then((list) => alive && setCatalogue(list))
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

  // MOCK metrics (T3.0) over the whole window, from the same mock intervals the timeline draws.
  const metrics = useMemo(
    () => (timeline ? mockMetrics(timeline.rows.sun, timeline.rows.earth, WINDOW_END_MS - WINDOW_START_MS) : null),
    [timeline],
  );
  // MOCK clearance series (T3.0) for the Clearance panel.
  const clearance = useMemo(
    () => (selected ? mockClearanceData(selected, WINDOW_START_MS, WINDOW_END_MS) : null),
    [selected],
  );

  // Picking or clearing a site changes the layout (side card, full bar, hint): do it as a smooth morph.
  const selectSite = useCallback((id: string | null) => smoothly(() => setSelectedId(id)), []);
  const onCustom = useCallback((coords: { latDeg: number; lonDegEast: number }) => {
    setCustomState((s) => ({ ...s, status: 'loading' }));
    resolveCustomSite(coords, import.meta.env.VITE_BACKEND_URL).then((result) => {
      setCustomState({ status: 'done', result });
      smoothly(() => setSelectedId(CUSTOM_ID));
    });
  }, []);
  // Outcome of an example profile at every site, shown on the Moon pins (T4.7). MOCK until T2.6.
  const [outcomeProfileId, setOutcomeProfileId] = useState<string | null>(null);
  const outcomes = useMemo(() => {
    const profile = EXAMPLE_PROFILES.find((p) => p.id === outcomeProfileId);
    return profile && sites ? profileOutcomes(sites, profile, WINDOW_START_MS) : null;
  }, [outcomeProfileId, sites]);
  const sitePicker = useMemo(
    () => ({ onCustom, custom: customState, outcomeProfileId, onOutcomeProfile: setOutcomeProfileId, outcomes }),
    [onCustom, customState, outcomeProfileId, outcomes],
  );
  const workspace = useWorkspace({
    clock,
    clearance,
    timeline,
    metrics,
    ephemerisReady,
    windowStartMs: WINDOW_START_MS,
    sites,
    selectedId,
    onSelect: selectSite,
    sitePicker,
    activeSite,
    horizon,
    mock: true,
  });

  const openSiteSky = () => {
    if (!selectedId && sites?.[0]) setSelectedId(sites[0].id);
    setScale('site');
  };

  return (
    <>
      <MoonView
        clock={clock}
        sites={sites}
        ephemerisReady={ephemerisReady}
        dataError={dataError}
        selectedId={selectedId}
        onSelect={selectSite}
        entered={entered}
        onEnter={() => setEntered(true)}
        showTimeline={showTimeline}
        onToggleTimeline={() => smoothly(() => setShowTimeline((v) => !v))}
        timelineTableOpen={timelineTableOpen}
        active={scale === 'moon'}
        onOpenSiteSky={openSiteSky}
        workspace={workspace}
        systemScale={systemScale}
        onSystemScale={(on) => smoothly(() => setSystemScale(on))}
        outcomes={outcomes}
      >
        <Timeline clock={clock} data={timeline} mock open={showTimeline} onTableChange={setTimelineTableOpen} bar={Boolean(selected)} />
        <TimeControls clock={clock} eventsAreMock bar={Boolean(selected)} />
      </MoonView>
      {scale === 'site' && activeSite && (
        <SiteView
          clock={clock}
          site={activeSite}
          horizon={horizon}
          horizonLoading={horizonLoading}
          ephemerisReady={ephemerisReady}
          dataError={dataError}
          onBackToMoon={() => setScale('moon')}
          showTimeline={showTimeline}
          onToggleTimeline={() => smoothly(() => setShowTimeline((v) => !v))}
        >
          <Timeline clock={clock} data={timeline} mock open={showTimeline} onTableChange={setTimelineTableOpen} bar />
          <TimeControls clock={clock} eventsAreMock bar />
        </SiteView>
      )}
    </>
  );
}
