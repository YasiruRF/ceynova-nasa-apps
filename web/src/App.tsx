import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MARGIN_DEG } from './core/config';
import { createClock } from './core/clock';
import type { HorizonProfile, Site } from './core/types';
import { availableSample, createYearLoader, httpFetchYear } from './data/ephemerisYears';
import { fetchSites } from './data/sites';
import { profileOutcomes } from './ui/SitePicker/outcomes';
import { CUSTOM_ID, MAX_USER_PINS, buildCustomSite, resolveCustomSite, type CustomSiteResult } from './ui/SitePicker/customSite';
import type { LanderClass } from './core/types';
import { useWorkspace } from './ui/Workspace/useWorkspace';
import { smoothly } from './ui/smooth';
import './ui/smooth.css';
import { allEvents, eventFinder } from './core/events';
import { EXAMPLE_PROFILES } from './core/scoring';
import { decodePermalink, encodePermalink, parseCustomId, type Mode } from './core/permalink';
import { clearanceSeries, skyAt, skyTrack, tierOf } from './data/science';
import { useScience } from './data/scienceClient';
import { decodePlan, defaultPlanner, encodePlan, type Outcome, type PlannerState } from './core/planner';
import { MoonView } from './ui/MoonView/MoonView';
import { PinCompare } from './ui/PinCompare/PinCompare';
import { SiteView } from './ui/SiteView/SiteView';
import { TimeControls } from './ui/TimeControls/TimeControls';
import { Timeline } from './ui/Timeline/Timeline';
import { scenarioGaps, type TimelineData } from './ui/Timeline/timelineLayout';

const DAY_MS = 86_400_000;
const MAX_COMPARE_PINS = 4;
// A permalink (CONTRACTS section 9) restores scenario A, the mode and the clock time; otherwise the
// window starts now and runs for one lunar day and night (29.5 days, Part 5).
const LINK = decodePermalink(window.location.search);
const LINK_CUSTOM = LINK.a ? parseCustomId(LINK.a.siteId) : null;
const TODAY_UTC_MS = Math.floor(Date.now() / DAY_MS) * DAY_MS;
const INITIAL_WINDOW = { startMs: LINK.a?.startMs ?? Date.now(), durationMs: LINK.a?.durationMs ?? 14 * DAY_MS };
const yearLoader = createYearLoader(httpFetchYear(import.meta.env.BASE_URL));
/** Ephemeris sample on the main thread, or null when that time is not loaded. */
const sampleOrNull = availableSample;

// One clock for the app (CONTRACTS section 7), created outside React so StrictMode's
// double effects cannot dispose it. It starts at the current time and runs at 1 hour
// per second until the user changes it with the time controls.
const clock = createClock({
  windowStartMs: INITIAL_WINDOW.startMs,
  windowEndMs: INITIAL_WINDOW.startMs + INITIAL_WINDOW.durationMs,
  tMs: LINK.tMs !== undefined && LINK.tMs >= INITIAL_WINDOW.startMs && LINK.tMs <= INITIAL_WINDOW.startMs + INITIAL_WINDOW.durationMs ? LINK.tMs : undefined,
  speedSimSecPerRealSec: 3600,
  loop: true,
});

export function App() {
  const [catalogue, setCatalogue] = useState<Site[] | null>(null);
  const [customState, setCustomState] = useState<{ status: 'idle' | 'loading' | 'done'; result: CustomSiteResult | null }>({
    status: 'idle',
    result: null,
  });
  const [userPins, setUserPins] = useState<Site[]>([]);
  const userPinSeq = useRef(1);
  const userPinProfiles = useRef(new Map<string, HorizonProfile | null>());
  const [ephemerisReady, setEphemerisReady] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(LINK.a && !LINK_CUSTOM ? LINK.a.siteId : null);
  const [entered, setEntered] = useState(Boolean(LINK.a || LINK.plan || LINK.panel));
  const [mode, setMode] = useState<Mode>(LINK.mode ?? 'planner');
  // Mission planner state (core/planner.ts); the planner page is a mode of the Moon view.
  const [plan, setPlan] = useState<PlannerState>(() => decodePlan(LINK.plan, TODAY_UTC_MS) ?? defaultPlanner(TODAY_UTC_MS));
  const [planPage, setPlanPage] = useState(false);
  // The mission window (Part 5): a start and a duration. The clock window always matches it.
  const [win, setWin] = useState(INITIAL_WINDOW);
  const [windowBusy, setWindowBusy] = useState(false);
  const [windowError, setWindowError] = useState<string | null>(null);
  const WINDOW_START_MS = win.startMs;
  const EXAMPLE_SITE_ID = 'shackleton_rim';
  const WINDOW_END_MS = win.startMs + win.durationMs;
  const [scale, setScale] = useState<'moon' | 'site'>('moon');
  const [systemScale, setSystemScale] = useState(false);
  const [landerClass, setLanderClass] = useState<LanderClass>(LINK.a?.landerClass ?? 'medium');
  const customRequest = useRef(0);
  const windowRequest = useRef(0);
  const [showTimeline, setShowTimeline] = useState(false);
  const [timelineTableOpen, setTimelineTableOpen] = useState(false);
  // Pins picked for the side-by-side comparison window (any pin, up to MAX_COMPARE_PINS).
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);

  // The custom point (T3.9) joins the catalogue so it gets a pin, a tier badge and a timeline like any site.
  const science = useScience();
  const scienceVersion = science.version();
  useEffect(() => {
    if (catalogue) science.setSites(customState.result ? [...catalogue, customState.result.site] : catalogue);
  }, [catalogue, customState.result, science]);
  const sites = useMemo(() => {
    if (!catalogue) return null;
    const all = [
      ...catalogue,
      ...(customState.result ? [customState.result.site] : []),
      ...userPins,
    ];
    science.setSites(all);
    // The tier badge is the tier actually computed: a terrain site with no usable horizon file says geometric.
    return all.map((s) => {
      const h = science.horizon(s.id, landerClass);
      return h && tierOf(h) !== s.tier ? { ...s, tier: tierOf(h) } : s;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- scienceVersion changes when a horizon arrives
  }, [catalogue, customState.result, userPins, science, scienceVersion, landerClass]);
  const selected = sites?.find((s) => s.id === selectedId) ?? null;
  // Picked pins that still exist (a removed pin drops out of the comparison), in the order they were picked.
  const compareSites = useMemo(
    () => compareIds.map((id) => sites?.find((s) => s.id === id)).filter((s): s is Site => Boolean(s)),
    [compareIds, sites],
  );
  const toggleCompare = useCallback((id: string) => {
    setCompareIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : prev.length >= MAX_COMPARE_PINS ? prev : [...prev, id]));
  }, []);
  const closeCompare = useCallback(() => smoothly(() => setCompareOpen(false)), []);
  // The window needs at least two pins; if one is removed down to one, it closes.
  useEffect(() => { if (compareOpen && compareSites.length < 2) setCompareOpen(false); }, [compareOpen, compareSites.length]);
  const activeSite = selectedId ? selected : sites?.[0] ?? null;
  // Real intervals and metrics for the selected site over the clock window; null while the worker computes.
  const result = selectedId
    ? science.scenario({ siteId: selectedId, landerClass, startMs: WINDOW_START_MS, durationMs: WINDOW_END_MS - WINDOW_START_MS })
    : null;

  const horizonState = activeSite ? science.horizonState(activeSite.id, landerClass) : null;
  const horizon = horizonState?.status === 'ready' ? horizonState.profile : null;
  const horizonLoading = !!activeSite && (!horizonState || horizonState.status === 'loading');
  const horizonReason = horizonState?.status === 'ready' ? horizonState.reason : null;
  const retryData = useCallback(() => {
    const request = windowRequest.current;
    setDataError(null);
    yearLoader.availableWindow(WINDOW_START_MS, WINDOW_END_MS).then(() => {
      if (request !== windowRequest.current) return;
      setEphemerisReady(true);
      // Main-thread charts/readouts must resample after the loader cache changes too.
      setWin((w) => ({ ...w }));
    }).catch((err: Error) => { if (request === windowRequest.current) setDataError(err.message); });
  }, [WINDOW_START_MS, WINDOW_END_MS]);
  useEffect(() => {
    clock.setEventFinder(result ? eventFinder({ sun: result.sunResult, earth: result.earthResult }, result.marginDeg) : null);
  }, [result]);

  useEffect(() => {
    let alive = true;
    const base = import.meta.env.BASE_URL;
    yearLoader
      .availableWindow(INITIAL_WINDOW.startMs, INITIAL_WINDOW.startMs + INITIAL_WINDOW.durationMs)
      .then(() => {
        if (!alive) return;
        setEphemerisReady(true);
        clock.play();
      })
      .catch((err: Error) => { if (alive) { setDataError(`Sun and Earth positions could not be loaded: ${err.message}`); setEphemerisReady(true); } });
    fetchSites(base)
      .then((list) => alive && setCatalogue(list))
      .catch((err: Error) => alive && setDataError(err.message));
    return () => {
      alive = false;
    };
  }, []);

  // Timeline rows and events from the real intervals (core/visibility.ts, computed in the worker).
  const timeline = useMemo<TimelineData | null>(() => {
    if (!result) return null;
    return {
      startMs: WINDOW_START_MS,
      endMs: WINDOW_END_MS,
      rows: { sun: result.sun, earth: result.earth, both: result.both },
      gaps: scenarioGaps(result),
      events: [
        ...allEvents(result.sun).map((e) => ({ ...e, row: 'sun' as const })),
        ...allEvents(result.earth).map((e) => ({ ...e, row: 'earth' as const })),
      ],
    };
  }, [result, WINDOW_START_MS, WINDOW_END_MS]);
  const metrics = result?.metrics ?? null;
  // Clearance series for the chart, from the same horizon and ephemeris the intervals use.
  const scienceHorizon = selectedId && ephemerisReady ? science.horizon(selectedId, landerClass) : null;
  const clearance = useMemo(() => {
    if (!scienceHorizon) return null;
    const series = (body: 'sun' | 'earth') => clearanceSeries(body, scienceHorizon, WINDOW_START_MS, WINDOW_END_MS, 30 * 60_000, sampleOrNull);
    return { startMs: WINDOW_START_MS, endMs: WINDOW_END_MS, marginDeg: MARGIN_DEG[tierOf(scienceHorizon)], sun: series('sun'), earth: series('earth') };
  }, [scienceHorizon, WINDOW_START_MS, WINDOW_END_MS, win]);
  // Sky tracks for the sky path plot (T4.5) and live sky positions for the explainers and the solar panel.
  const skyPath = useMemo(() => {
    if (!scienceHorizon) return null;
    const track = (body: 'sun' | 'earth') => skyTrack(body, scienceHorizon, WINDOW_START_MS, WINDOW_END_MS, 60 * 60_000, sampleOrNull);
    return { horizon: scienceHorizon, sun: track('sun'), earth: track('earth') };
  }, [scienceHorizon, WINDOW_START_MS, WINDOW_END_MS, win]);
  const sunSkyAt = useMemo(() => (scienceHorizon ? skyAt('sun', scienceHorizon, sampleOrNull) : null), [scienceHorizon, win]);
  const earthSkyAt = useMemo(() => (scienceHorizon ? skyAt('earth', scienceHorizon, sampleOrNull) : null), [scienceHorizon, win]);

  // Move the mission window after loading available years; missing years stay explicit gaps.
  const changeWindow = useCallback((startMs: number, durationMs: number, siteId?: string) => {
    const request = ++windowRequest.current;
    setWindowBusy(true);
    setWindowError(null);
    yearLoader
      .availableWindow(startMs, startMs + durationMs)
      .then(() => {
        if (request !== windowRequest.current) return;
        clock.pause();
        clock.setWindow(startMs, startMs + durationMs);
        clock.setTime(startMs);
        setWin({ startMs, durationMs });
        setDataError(null);
        if (siteId) { ++customRequest.current; setSelectedId(siteId); }
      })
      .catch((err: Error) => { if (request === windowRequest.current) setWindowError(err.message); })
      .finally(() => { if (request === windowRequest.current) setWindowBusy(false); });
  }, []);
  // "Go to a date and time" and Live (time controls). The window is moved so that a quarter of it lies
  // before the chosen moment, which leaves room to run time backwards. Available years load first;
  // missing periods stay unavailable, while network/corrupt-file errors reject with their details.
  const goTo = useCallback(async (tMs: number, live: boolean) => {
    const request = ++windowRequest.current;
    setWindowBusy(false);
    setWindowError(null);
    const { windowStartMs, windowEndMs } = clock.getState();
    const durationMs = windowEndMs - windowStartMs;
    if (tMs < windowStartMs || tMs > windowEndMs) {
      const startMs = tMs - durationMs / 4;
      await yearLoader.availableWindow(startMs, startMs + durationMs);
      if (request !== windowRequest.current) return;
      clock.pause();
      clock.setWindow(startMs, startMs + durationMs);
      setWin({ startMs, durationMs });
    }
    clock.pause();
    if (live) clock.setSpeed(1);
    else if (clock.getState().speedSimSecPerRealSec === 1) clock.setSpeed(3600);
    clock.setTime(tMs);
    if (live) clock.play();
  }, []);
  const copyLink = useCallback(() => {
    const url = `${window.location.origin}${window.location.pathname}?${permalinkQuery(clock.getTimeMs())}`;
    void navigator.clipboard?.writeText(url);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- permalinkQuery is rebuilt every render from current state
  }, [selectedId, win, mode, customState.result, plan, planPage]);
  const dateWindow = useMemo(
    () => ({ windowStartMs: win.startMs, windowDurationMs: win.durationMs, onWindow: changeWindow, error: windowError, busy: windowBusy, onCopyLink: copyLink }),
    [win, changeWindow, windowError, windowBusy, copyLink],
  );

  // Permalink for the current state (T5.6). A custom point is written as custom:<lat>:<lon>.
  const uiRef = useRef<{ panel?: string; detail?: 'simple' | 'science'; plan?: boolean }>({ panel: LINK.panel ?? (LINK.plan ? 'gplan' : undefined), detail: LINK.detail, plan: Boolean(LINK.plan) });
  const permalinkQuery = (tMs: number): string => {
    const c = customState.result?.site;
    const siteId = selectedId === CUSTOM_ID && c ? `custom:${c.latDeg}:${c.lonDegEast}` : selectedId;
    return encodePermalink({
      a: siteId ? { siteId, startMs: win.startMs, durationMs: win.durationMs, landerClass } : undefined,
      mode,
      tMs,
      plan: planPage || uiRef.current.plan ? encodePlan(plan) : undefined,
      panel: planPage ? undefined : uiRef.current.panel,
      detail: uiRef.current.detail === 'science' ? 'science' : undefined,
    });
  };
  useEffect(() => {
    if (!entered) return;
    window.history.replaceState(null, '', `${window.location.pathname}?${permalinkQuery(clock.getTimeMs())}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- rewritten when the scenario or the mode changes, not every frame
  }, [entered, selectedId, win, mode, customState.result, plan, planPage]);

  // Picking or clearing a site changes the layout (side card, full bar, hint): do it as a smooth morph.
  const selectSite = useCallback((id: string | null) => {
    ++customRequest.current; // A later explicit site selection wins over a pending custom response.
    setCustomState((s) => s.status === 'loading' ? { ...s, status: s.result ? 'done' : 'idle' } : s);
    smoothly(() => {
      setSelectedId(id);
      if (id !== null) setSystemScale(false);
    });
  }, []);
  const onCustom = useCallback((coords: { latDeg: number; lonDegEast: number }) => {
    const request = ++customRequest.current;
    setCustomState((s) => ({ ...s, status: 'loading' }));
    resolveCustomSite(coords, import.meta.env.VITE_BACKEND_URL, {}, landerClass).then((result) => {
      if (request !== customRequest.current) return;
      science.setSites([result.site]);
      science.setProfile(CUSTOM_ID, result.profile ?? null, result.note);
      setCustomState({ status: 'done', result });
      smoothly(() => setSelectedId(CUSTOM_ID));
    });
  }, [science, landerClass]);
  const userPinIds = useMemo(() => new Set(userPins.map((p) => p.id)), [userPins]);
  const onAddUserPin = useCallback(
    (coords: { latDeg: number; lonDegEast: number }): boolean => {
      if (userPins.length >= MAX_USER_PINS) return false;
      const num = userPinSeq.current++;
      const id = `user-pin-${num}`;
      const name = `Pin ${num} (${coords.latDeg.toFixed(2)}°, ${coords.lonDegEast.toFixed(2)}°)`;
      const immediate = { ...buildCustomSite(coords, 'geometric', id, name), coordNote: 'Checking terrain data…' };
      userPinProfiles.current.set(id, null);
      science.setSites([immediate]);
      science.setProfile(id, null);
      setUserPins((prev) => [...prev, immediate]);
      setCompareIds((prev) => (prev.length < MAX_COMPARE_PINS && !prev.includes(id) ? [...prev, id] : prev));
      smoothly(() => {
      setSelectedId(id);
      if (id !== null) setSystemScale(false);
    });
      void resolveCustomSite(coords, import.meta.env.VITE_BACKEND_URL, { id, name }, landerClass).then((res) => {
        if (!userPinProfiles.current.has(id)) return; // removed before backend responded
        const nextSite = { ...res.site, coordNote: res.note };
        userPinProfiles.current.set(id, res.profile ?? null);
        science.setSites([nextSite]);
        science.setProfile(id, res.profile ?? null, res.note);
        setUserPins((prev) => prev.map((p) => (p.id === id ? nextSite : p)));
      });
      return true;
    },
    [science, userPins.length, landerClass],
  );
  const onRemoveUserPin = useCallback(
    (id: string) => {
      userPinProfiles.current.delete(id);
      science.setProfile(id, null);
      setUserPins((prev) => prev.filter((p) => p.id !== id));
      smoothly(() => setSelectedId((cur) => (cur === id ? null : cur)));
    },
    [science],
  );
  const onClearUserPins = useCallback(() => {
    for (const p of userPins) {
      userPinProfiles.current.delete(p.id);
      science.setProfile(p.id, null);
    }
    setUserPins([]);
    smoothly(() => setSelectedId((cur) => (cur && userPinIds.has(cur) ? null : cur)));
  }, [science, userPins, userPinIds]);
  useEffect(() => {
    if (LINK_CUSTOM) onCustom(LINK_CUSTOM);
  }, [onCustom]);
  const retryScientificData = useCallback(() => {
    retryData();
    const custom = customState.result;
    if (selectedId === CUSTOM_ID && custom) onCustom({ latDeg: custom.site.latDeg, lonDegEast: custom.site.lonDegEast });
  }, [retryData, customState.result, selectedId, onCustom]);
  // Outcome of an example profile at every site, shown on the Moon pins (T4.7).
  const [outcomeProfileId, setOutcomeProfileId] = useState<string | null>(null);
  const outcomes = useMemo(() => {
    const profile = EXAMPLE_PROFILES.find((p) => p.id === outcomeProfileId);
    return profile && sites ? profileOutcomes(sites, profile, WINDOW_START_MS, science, landerClass) : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- scienceVersion changes when a result arrives
  }, [outcomeProfileId, sites, science, scienceVersion, WINDOW_START_MS, landerClass]);
  const sitePicker = useMemo(
    () => ({ onCustom, custom: customState, outcomeProfileId, onOutcomeProfile: setOutcomeProfileId, outcomes }),
    [onCustom, customState, outcomeProfileId, outcomes],
  );
  // Mission planner (docs/Mission_Questionnaire.md, core/planner.ts). The planner page is a mode of the Moon view.
  const [plannerOutcomes, setPlannerOutcomes] = useState<Record<string, Outcome> | null>(null);
  const [compareLoad, setCompareLoad] = useState<{ aStartMs: number; shiftDays: number; nonce: number } | null>(null);
  // A launch window from the planner: move the clock to touchdown and pin Compare's scenario B to it (A is the earliest date).
  const onLoadWindow = useCallback(
    (startMs: number, siteId: string) => {
      changeWindow(startMs, plan.durationDays * DAY_MS, siteId);
      setCompareLoad((c) => ({ aStartMs: plan.startMs, shiftDays: Math.round((startMs - plan.startMs) / DAY_MS), nonce: (c?.nonce ?? 0) + 1 }));
    },
    [changeWindow, plan.durationDays, plan.startMs],
  );
  const plannerCtx = useMemo(
    () => ({
      plan, setPlan, page: planPage, setPage: setPlanPage, onOutcomes: setPlannerOutcomes, onLoadWindow, compareLoad, loadedStartMs: win.startMs,
      permalink: () => `${window.location.origin}${window.location.pathname}?${permalinkQuery(clock.getTimeMs())}`,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- permalinkQuery is rebuilt every render from current state
    [plan, planPage, onLoadWindow, compareLoad, win.startMs, selectedId, win, mode, customState.result],
  );
  const workspace = useWorkspace({
    initial: { panel: LINK.panel ?? (LINK.plan ? 'gplan' : undefined), detail: LINK.detail, planLink: Boolean(LINK.plan) },
    clock,
    clearance,
    timeline,
    metrics,
    result,
    skyPath,
    sunSkyAt,
    earthSkyAt,
    science,
    mode,
    onMode: setMode,
    dateWindow,
    ephemerisReady,
    windowStartMs: WINDOW_START_MS,
    sites,
    selectedId,
    onSelect: selectSite,
    sitePicker,
    activeSite,
    horizon,
    landerClass,
    onLanderClass: setLanderClass,
    onRetryData: retryScientificData,
    dataError,
    planner: plannerCtx,
  });
  // A guided screen is stored as the panel 'g' + its name (letters only, as the link format requires).
  uiRef.current = { plan: workspace.route === 'plan' && Boolean(workspace.screen), panel: workspace.screen ? `g${workspace.screen}` : [...workspace.open][0], detail: workspace.detail };
  // Switch back to Moon scale if the user opens a site-picking Planner screen while in System view.
  useEffect(() => {
    if ((workspace.screen === 'where' || workspace.screen === 'advisor' || workspace.screen === 'find') && systemScale) {
      smoothly(() => setSystemScale(false));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the guide screen changes
  }, [workspace.screen]);
  useEffect(() => {
    if (!entered) return;
    window.history.replaceState(null, '', `${window.location.pathname}?${permalinkQuery(clock.getTimeMs())}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the open panel and detail level are part of the link
  }, [workspace.open, workspace.detail, workspace.screen]);


  // The play bar's window: the days the animation runs over.
  const playWindow = { startMs: win.startMs, durationMs: win.durationMs, onWindow: changeWindow, busy: windowBusy, error: windowError };

  const openSiteSky = () => {
    if (!selectedId && sites?.[0]) setSelectedId(sites[0].id);
    setScale('site');
  };

  const returnToLanding = () => {
    setScale('moon');
    setSystemScale(false);
    setEntered(false);
  };

  return (
    <>
      <MoonView
        clock={clock}
        sites={sites}
        ephemerisReady={ephemerisReady}
        horizonLoading={Boolean(selected) && horizonLoading}
        horizonReason={horizonReason}
        dataError={dataError}
        selectedId={selectedId}
        onSelect={selectSite}
        entered={entered}
        onEnter={(door) => {
          setEntered(true);
          // "Check a landing" starts with a prepared example so the first step is never empty.
          if (door === 'evaluate' && !selectedId && sites?.some((s) => s.id === EXAMPLE_SITE_ID)) selectSite(EXAMPLE_SITE_ID);
        }}
        onLanding={returnToLanding}
        showTimeline={showTimeline}
        onToggleTimeline={() => smoothly(() => setShowTimeline((v) => !v))}
        timelineTableOpen={timelineTableOpen}
        active={scale === 'moon'}
        onOpenSiteSky={openSiteSky}
        workspace={workspace}
        systemScale={systemScale}
        onSystemScale={(on) => smoothly(() => setSystemScale(on))}
        outcomes={plannerOutcomes ?? outcomes}
        userPinIds={userPinIds}
        maxUserPins={MAX_USER_PINS}
        onAddUserPin={onAddUserPin}
        onRemoveUserPin={onRemoveUserPin}
        onClearUserPins={onClearUserPins}
        compare={{
          sites: compareSites,
          max: MAX_COMPARE_PINS,
          onToggle: toggleCompare,
          onOpen: () => smoothly(() => setCompareOpen(true)),
          onClear: () => { setCompareIds([]); setCompareOpen(false); },
        }}
      >
        <Timeline clock={clock} data={timeline} mock={false} open={showTimeline} onTableChange={setTimelineTableOpen} bar />
        <TimeControls clock={clock} eventsAreMock={false} bar onGoTo={goTo} window={playWindow} />
      </MoonView>
      {scale === 'moon' && entered && (
        <PinCompare
          sites={compareSites}
          open={compareOpen && compareSites.length >= 2}
          onClose={closeCompare}
          onRemove={toggleCompare}
          clock={clock}
          landerClass={landerClass}
          startMs={win.startMs}
          durationMs={win.durationMs}
          ephemerisReady={ephemerisReady}
        />
      )}
      {scale === 'site' && activeSite && (
        <SiteView
          clock={clock}
          site={activeSite}
          horizon={horizon}
          horizonLoading={horizonLoading}
          horizonReason={horizonReason}
          ephemerisReady={ephemerisReady}
          dataError={dataError}
          onBackToMoon={() => setScale('moon')}
          onLanding={returnToLanding}
          showTimeline={showTimeline}
          onToggleTimeline={() => smoothly(() => setShowTimeline((v) => !v))}
          mission={timeline}
          workspace={workspace}
        >
          <Timeline clock={clock} data={timeline} mock={false} open={showTimeline} onTableChange={setTimelineTableOpen} bar />
          <TimeControls clock={clock} eventsAreMock={false} bar onGoTo={goTo} window={playWindow} />
        </SiteView>
      )}
    </>
  );
}
