import { ShellNav } from '../ShellNav/ShellNav';
import { Journey } from '../Journey/Journey';
import '../ShellNav/ShellNav.css';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { ClockStore } from '../../core/clock';
import { availableSample } from '../../data/ephemerisYears';
import type { Site } from '../../core/types';
import {
  MoonScene,
  frameInputsFromSample,
  latLonFromUnit,
  placePins,
  visibleLabels,
} from '../../gl/scenes/moon';
import { LUNAR_FEATURES, visibleFeatureLabels } from '../../data/lunarFeatures';
import { Chip, SourceTag } from '../components';
import { PanelManager, usePanelManager, type PanelItem } from '../PanelManager';
import { CompareTray } from '../PinCompare/CompareTray';
import { FeatureTour, TOUR_STORAGE_KEY } from '../Tour/FeatureTour';
import { useClockFrame } from '../useClock';
import { PathsBar } from './PathsToggle';
import { PlayExtrasContext } from '../TimeControls/TimeControls';
import './PathsToggle.css';
import { TravelLines } from './travelLines';
import { LUNAR_REGIONS, LunarRegionsOverlay, classifyLunarRegion, type LunarRegionId } from './lunarRegions';
import { useDockReserve } from '../useDockReserve';
import type { Outcome } from '../../core/types';
import { WORKSPACE_PANELS, type WorkspaceBinding } from '../Workspace/workspace';
import {
  TIER_LABEL,
  coordKindLabel,
  coordSourceTag,
  formatLat,
  formatLonEast,
  formatUtc,
  shortName,
} from './labels';
import './MoonView.css';

export interface MoonViewProps {
  clock: ClockStore;
  /** null while loading */
  sites: Site[] | null;
  /** true once the ephemeris for the clock window is in memory */
  ephemerisReady: boolean;
  horizonLoading?: boolean;
  horizonReason?: string | null;
  /** plain-language problem with the data, or null */
  dataError: string | null;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** False on the initial landing screen (hides pins, time readout, and panels). */
  entered?: boolean;
  /** Called when the user clicks the landing Enter button. */
  onEnter?: (door?: string) => void;
  /** Called when the user clicks the header brand/logo to return to the landing screen. */
  onLanding?: () => void;
  /** Whether the timeline strip in the bottom dock is expanded. */
  showTimeline?: boolean;
  /** Toggle the timeline strip in the bottom dock. */
  onToggleTimeline?: () => void;
  /** Extra bottom clearance (px) when the timeline table is expanded. */
  timelineTableOpen?: boolean;
  /** Whether MoonView is the active visible scale (false while Site Sky is open). */
  active?: boolean;
  /** True at the system scale (true size and distance) (T4.4). The camera travels there and back in one continuous path. */
  systemScale?: boolean;
  onSystemScale?: (on: boolean) => void;
  /** Switch to first-person Site Sky view (T4.2) after descent. */
  onOpenSiteSky?: () => void;
  /** Outcome per site id for the active profile (T4.7). Pins show it by ring style and text. */
  outcomes?: Record<string, Outcome> | null;
  /** Workspace panels (sites, metrics, clearance, compare, method) opened from the header. */
  workspace?: WorkspaceBinding;
  /** User-placed pin ids (up to maxUserPins) and handlers to add/remove them. */
  userPinIds?: ReadonlySet<string>;
  maxUserPins?: number;
  onAddUserPin?: (coords: { latDeg: number; lonDegEast: number }) => boolean;
  onRemoveUserPin?: (id: string) => void;
  onClearUserPins?: () => void;
  /** Pins picked for the side-by-side comparison, and the handlers that change and open it. */
  compare?: { sites: Site[]; max: number; onToggle: (id: string) => void; onOpen: () => void; onClear: () => void };
  /** Extra interface drawn over the scene (time controls and later panels). */
  children?: ReactNode;
}

const PANEL_CONFIGS = [
  {
    id: 'site',
    title: 'Selected site',
    defaultPosition: { x: 24, y: 74 },
    size: { width: 310, height: 410 },
  },
  ...WORKSPACE_PANELS.map((p, i) => ({
    id: p.id,
    title: p.title,
    defaultPosition: { x: 350 + i * 28, y: 74 + i * 28 },
  })),
];

/**
 * Moon-scale view (T4.3): the lit Moon, a pin for every catalogue site with its tier
 * badge, and a card for the selected site. Per-frame work (pin positions, clock text)
 * is written straight to the DOM; React state holds only the selection.
 */
export function MoonView({
  clock,
  sites,
  ephemerisReady,
  horizonLoading = false,
  horizonReason = null,
  dataError,
  selectedId,
  onSelect,
  entered = true,
  onEnter,
  onLanding,
  showTimeline = false,
  onToggleTimeline,
  timelineTableOpen = false,
  active = true,
  onOpenSiteSky,
  systemScale = false,
  onSystemScale,
  workspace,
  outcomes,
  userPinIds,
  maxUserPins = 5,
  onAddUserPin,
  onRemoveUserPin,
  onClearUserPins,
  compare,
  children,
}: MoonViewProps) {
  const rootRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<MoonScene | null>(null);
  const pinEls = useRef(new Map<string, HTMLButtonElement>());
  const featureEls = useRef(new Map<string, HTMLSpanElement>());
  const timeEl = useRef<HTMLSpanElement>(null);
  const sunEl = useRef<HTMLSpanElement>(null);
  const sitesRef = useRef<Site[]>([]);
  const selectedRef = useRef<string | null>(null);

  const [glError, setGlError] = useState<string | null>(null);
  const [texturesReady, setTexturesReady] = useState(false);
  const [chrome, setChrome] = useState(true);
  const [tourOpen, setTourOpen] = useState(false);

  useEffect(() => {
    if (!entered) {
      setTourOpen(false);
      return;
    }
    try {
      if (!localStorage.getItem(TOUR_STORAGE_KEY)) setTourOpen(true);
    } catch {
      // Ignore storage access errors in restricted contexts.
    }
  }, [entered]);

  const closeTour = () => {
    setTourOpen(false);
    try {
      localStorage.setItem(TOUR_STORAGE_KEY, '1');
    } catch {
      // Ignore storage access errors in restricted contexts.
    }
  };
  // Travel lines: Sun, Earth and Moon paths over the clock window (a 2D overlay on the scene).
  const [showPaths, setShowPaths] = useState(false);
  const showPathsRef = useRef(false);
  showPathsRef.current = showPaths;
  // Illuminating Moon & Earth indicators in System view (independent of Show paths).
  const [showSystemBodies, setShowSystemBodies] = useState(true);
  const showSystemBodiesRef = useRef(true);
  showSystemBodiesRef.current = showSystemBodies;
  const trailsCanvas = useRef<HTMLCanvasElement>(null);
  const trailsRef = useRef<TravelLines | null>(null);
  const regionsCanvas = useRef<HTMLCanvasElement>(null);
  const regionsRef = useRef<LunarRegionsOverlay | null>(null);
  const [hoverRegion, setHoverRegion] = useState<{
    id: LunarRegionId;
    latDeg: number;
    lonDegEast: number;
    x: number;
    y: number;
  } | null>(null);
  const hoverRegionIdRef = useRef<LunarRegionId | null>(null);
  hoverRegionIdRef.current = hoverRegion?.id ?? null;
  const showRegionsRef = useRef(false);
  showRegionsRef.current = entered && !systemScale && chrome;
  const [descending, setDescending] = useState(false);
  const [pinMode, setPinMode] = useState(false);
  const [pinNotice, setPinNotice] = useState<string | null>(null);
  const [comparePickMode, setComparePickMode] = useState(false);
  const downPtRef = useRef<{ x: number; y: number } | null>(null);
  const prevActiveRef = useRef(active);

  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  sitesRef.current = sites ?? [];
  selectedRef.current = selectedId;
  const selected = sites?.find((s) => s.id === selectedId) ?? null;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const coarse = window.matchMedia('(pointer: coarse)').matches;
    const q = new URLSearchParams(window.location.search).get('q');
    const made = MoonScene.create(canvas, {
      tier: q === 'high' || q === 'low' ? q : coarse ? 'low' : 'high',
      onFrame: (cam, w, h) => {
        const tl = trailsRef.current;
        const mix = sceneRef.current?.getSystemMix() ?? 0;
        if (tl) {
          if (showPathsRef.current || (mix > 0.02 && showSystemBodiesRef.current)) {
            if (showPathsRef.current) {
              const st = clock.getState();
              tl.sync(st.windowStartMs, st.windowEndMs);
            }
            tl.draw(cam, w, h, clock.getTimeMs(), mix, {
              showPaths: showPathsRef.current,
              showSystemBodies: showSystemBodiesRef.current,
            });
          } else tl.clear();
        }
        const rl = regionsRef.current;
        if (rl) {
          if (showRegionsRef.current && mix < 0.25) {
            rl.draw(cam, w, h, hoverRegionIdRef.current, Math.max(0, 1 - mix * 4));
          } else rl.clear();
        }
        const aspect = w / h;
        const placed = placePins(sitesRef.current, cam, aspect);
        const labels = visibleLabels(placed, w, h, selectedRef.current);
        for (const p of placed) {
          const el = pinEls.current.get(p.id);
          if (!el) continue;
          el.style.transform = `translate3d(${(p.x * w).toFixed(1)}px, ${(p.y * h).toFixed(1)}px, 0)`;
          el.dataset.hidden = String(!p.visible);
          el.dataset.label = String(labels.has(p.id));
        }

        const placedFeatures = placePins(LUNAR_FEATURES, cam, aspect);
        const shownFeatures = visibleFeatureLabels(placedFeatures, placed, w, h);
        for (const f of placedFeatures) {
          const el = featureEls.current.get(f.id);
          if (!el) continue;
          el.style.transform = `translate3d(${(f.x * w).toFixed(1)}px, ${(f.y * h).toFixed(1)}px, 0)`;
          el.dataset.hidden = String(!f.visible || !shownFeatures.has(f.id));
        }
      },
    });
    if ('error' in made) {
      setGlError(made.error);
      return;
    }
    const scene = made.scene;
    sceneRef.current = scene;
    if (trailsCanvas.current) trailsRef.current = new TravelLines(trailsCanvas.current);
    if (regionsCanvas.current) regionsRef.current = new LunarRegionsOverlay(regionsCanvas.current);
    let alive = true;
    scene
      .loadTextures(import.meta.env.BASE_URL)
      .then(() => alive && setTexturesReady(true))
      .catch((err: Error) => alive && setGlError(`Moon imagery could not be loaded: ${err.message}`));
    return () => {
      alive = false;
      sceneRef.current = null;
      trailsRef.current = null;
      regionsRef.current = null;
      scene.dispose();
    };
  }, []);

  /** Feed the renderer and the clock readouts. Runs outside React. */
  const push = (tMs: number) => {
    if (timeEl.current) timeEl.current.textContent = formatUtc(tMs);
    const sample = ephemerisReady ? availableSample(tMs) : null;
    if (!sample) {
      if (sunEl.current) sunEl.current.textContent = ephemerisReady ? 'Data unavailable at this time' : 'Loading scientific data...';
      return;
    }
    sceneRef.current?.setFrame(frameInputsFromSample(sample, performance.now() / 1000));
    if (timeEl.current) timeEl.current.textContent = formatUtc(tMs);
    if (sunEl.current) {
      const sub = latLonFromUnit(sample.sunUnit);
      sunEl.current.textContent = `${formatLat(sub.latDeg)}  ${formatLonEast(sub.lonDegEast)}`;
    }
  };
  useClockFrame(clock, push);
  useEffect(() => {
    push(clock.getTimeMs());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ephemerisReady, texturesReady]);

  // Pins and travel lines are drawn by the scene's frame callback, so ask for a frame when they change.
  useEffect(() => {
    sceneRef.current?.invalidate();
  }, [sites, selectedId, chrome, entered, showPaths, showSystemBodies, systemScale, hoverRegion?.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!active) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'h' || e.key === 'H') setChrome((c) => !c);
      if (e.key === 'Escape') onSelectRef.current(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active]);

  useEffect(() => {
    const wasActive = prevActiveRef.current;
    prevActiveRef.current = active;
    if (!wasActive && active) {
      setDescending(false);
      const target = sitesRef.current.find((s) => s.id === selectedRef.current) ?? sitesRef.current[0];
      if (target) sceneRef.current?.ascendFrom(target.latDeg, target.lonDegEast);
    }
  }, [active]);

  const startDescent = (targetSite?: Site | null) => {
    const target = targetSite ?? selected ?? sites?.[0] ?? null;
    if (!target || !onOpenSiteSky || descending) return;
    if (!selectedId) onSelect(target.id);
    setDescending(true);
    sceneRef.current?.descendTo(target.latDeg, target.lonDegEast, () => {
      onOpenSiteSky();
      setDescending(false);
    });
  };

  // A selection made outside the Moon view (the site list) also moves the camera to the pin.
  useEffect(() => {
    const s = sitesRef.current.find((x) => x.id === selectedId);
    if (s && !systemScale) sceneRef.current?.flyTo(s.latDeg, s.lonDegEast);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  // Moon scale and system scale are one camera path (T4.4): the scene dollies and blends between them.
  useEffect(() => {
    sceneRef.current?.setScale(systemScale ? 'system' : 'moon');
  }, [systemScale, texturesReady]);

  const select = (site: Site) => {
    onSelect(site.id);
    sceneRef.current?.flyTo(site.latDeg, site.lonDegEast);
  };

  const ready = texturesReady && ephemerisReady && sites !== null;
  const panelSite = selected;
  const tag = panelSite ? coordSourceTag(panelSite) : null;

  // Desktop panels float, so a fixed margin is enough; on phones the sheet sits above the measured dock.
  const reserve = useDockReserve(
    rootRef,
    { left: selected ? (showTimeline ? (timelineTableOpen ? 450 : 230) : 124) : showTimeline ? (timelineTableOpen ? 450 : 265) : 100, right: selected ? 124 : 240 },
    `${showTimeline}${entered}${Boolean(selected)}${timelineTableOpen}`,
  );
  // Where each panel may sit: the site card clears the header, the right-hand panels clear the readouts.
  const panelLayout = useMemo(
    () => ({
      site: { minY: 74, width: 320 },
      ...Object.fromEntries(WORKSPACE_PANELS.map((p) => [p.id, { minY: 160, width: p.width }])),
    }),
    [],
  );
  const panelManager = usePanelManager({
    panels: PANEL_CONFIGS,
    reservedBottom: reserve.left,
    layout: panelLayout,
  });

  // A panel that was just opened comes to the front, so it is never hidden under an older one.
  const openIds = workspace?.open;
  const prevOpen = useRef<ReadonlySet<string>>(new Set());
  useEffect(() => {
    if (!openIds) return;
    for (const id of openIds) {
      if (prevOpen.current.has(id)) continue;
      panelManager.focus(id);
      panelManager.selectTab(id); // on a phone the new panel becomes the visible tab
      // On a desktop it opens at the right edge, in the empty space beside the Moon, never in the middle.
      const w = Math.min(WORKSPACE_PANELS.find((p) => p.id === id)?.width ?? 340, window.innerWidth - 16);
      // Start just under the time and sun-position readouts so no text is covered.
      const metaBottom = rootRef.current?.querySelector('.mv-meta')?.getBoundingClientRect().bottom ?? 120;
      if (id === 'pagemain') {
        // The planner's working panel opens at the left edge, under the header.
        const headBottom = rootRef.current?.querySelector('.mv-header')?.getBoundingClientRect().bottom ?? 64;
        panelManager.move(id, { x: 16, y: Math.ceil(headBottom) + 12 }, { width: w, height: 160 }, reserve.left);
      } else if (id === 'summary') {
        // The summary takes the right edge and pushes the advisor aside, left of it, never under the planner.
        panelManager.move(id, { x: window.innerWidth - w - 16, y: Math.ceil(metaBottom) + 12 }, { width: w, height: 160 }, reserve.right);
        const aw = Math.min(WORKSPACE_PANELS.find((p) => p.id === 'advisor')?.width ?? 420, window.innerWidth - 16);
        const planW = WORKSPACE_PANELS.find((p) => p.id === 'pagemain')?.width ?? 460;
        panelManager.move('advisor', { x: Math.max(16 + planW + 12, window.innerWidth - w - 16 - aw - 12), y: Math.ceil(metaBottom) + 12 }, { width: aw, height: 160 }, reserve.right);
      } else {
        panelManager.move(id, { x: window.innerWidth - w - 16, y: Math.ceil(metaBottom) + 12 }, { width: w, height: 160 }, reserve.right);
      }
    }
    if (prevOpen.current.has('summary') && !openIds.has('summary') && openIds.has('advisor')) {
      const aw = Math.min(WORKSPACE_PANELS.find((p) => p.id === 'advisor')?.width ?? 420, window.innerWidth - 16);
      const mb = rootRef.current?.querySelector('.mv-meta')?.getBoundingClientRect().bottom ?? 120;
      panelManager.move('advisor', { x: window.innerWidth - aw - 16, y: Math.ceil(mb) + 12 }, { width: aw, height: 160 }, reserve.right);
    }
    prevOpen.current = openIds;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openIds]);

  const workspaceItems = workspace?.items;
  const panelItems = useMemo<PanelItem[]>(() => {
    // Workspace panels sit on the right, so only the bar and the credit limit their height.
    // The planner's working panel sits on the left, so it clears the timeline like the site card does.
    const extra = (workspaceItems ?? []).map((i) => ({ ...i, reservedBottom: i.id === 'pagemain' ? reserve.left : reserve.right }));
    // On the planner page the selected-site card is not needed: the plan chooses the site.
    if (!panelSite || workspace?.planPage) return extra;
    return [
      {
        id: 'site',
        reservedBottom: reserve.left,
        onClose: () => onSelect(null),
        content: (
          <div className="mv-card__body">
            <p className="mv-card__name">{panelSite.name}</p>
            <div className="mv-card__chips">
              <Chip>{horizonLoading ? 'Loading selected horizon...' : TIER_LABEL[panelSite.tier]}</Chip>
            </div>
            {horizonReason && !horizonLoading && <p className="ws-note">{horizonReason}</p>}
            <dl className="mv-card__grid">
              <dt>Latitude</dt>
              <dd>{formatLat(panelSite.latDeg)}</dd>
              <dt>East longitude</dt>
              <dd>{formatLonEast(panelSite.lonDegEast)}</dd>
              <dt>Point</dt>
              <dd>
                {coordKindLabel(panelSite.coordKind)} {tag && <SourceTag source={tag} />}
              </dd>
            </dl>
            <div className="mv-card__actions">
              {onOpenSiteSky && !systemScale && (
                <Chip onClick={() => startDescent(panelSite)}>
                  {descending ? 'Descending…' : 'Enter Site Sky'}
                </Chip>
              )}
              <Chip onClick={() => sceneRef.current?.flyTo(panelSite.latDeg, panelSite.lonDegEast)}>Centre on site</Chip>
              {compare && (() => {
                const picked = compare.sites.some((s) => s.id === panelSite.id);
                const full = !picked && compare.sites.length >= compare.max;
                return (
                  <Chip onClick={full ? undefined : () => compare.onToggle(panelSite.id)}>
                    {picked ? 'Remove from compare' : full ? `Compare is full (${compare.max})` : `Add to compare (${compare.sites.length}/${compare.max})`}
                  </Chip>
                );
              })()}
              {userPinIds?.has(panelSite.id) && onRemoveUserPin && (
                <Chip onClick={() => onRemoveUserPin(panelSite.id)}>Remove pin</Chip>
              )}
              <Chip
                onClick={() => {
                  onSelect(null);
                  sceneRef.current?.resetView();
                }}
              >
                Reset view
              </Chip>
            </div>
          </div>
        ),
      },
      ...extra,
    ];
  }, [panelSite, selected, tag, horizonLoading, horizonReason, onSelect, workspaceItems, reserve.left, reserve.right, workspace?.planPage, compare?.sites, compare?.max]);

  if (glError) {
    return (
      <main className="mv">
        <section className="mv-notice" role="status">
          <p className="mv-notice__title">3D view unavailable</p>
          <p>{glError}</p>
        </section>
      </main>
    );
  }

  return (
    <main
      ref={rootRef}
      className="mv"
      data-ready={ready}
      data-bar="true"
      data-system={systemScale}
      data-chrome={chrome && !descending}
      data-entered={entered}
      data-panel={Boolean(workspace && workspace.open.size > 0)}
      data-pin-mode={pinMode && !systemScale}
      aria-hidden={!active}
      style={active ? undefined : { visibility: 'hidden', pointerEvents: 'none' }}
    >
      <canvas
        ref={canvasRef}
        className="mv-canvas"
        aria-label="The Moon with landing-site pins. Drag to orbit."
        onPointerMove={(e) => {
          if (!entered || systemScale || !chrome || e.buttons !== 0 || e.pointerType === 'touch') {
            if (hoverRegion) setHoverRegion(null);
            return;
          }
          const hit = sceneRef.current?.raycastAt(e.clientX, e.clientY) ?? null;
          if (!hit) {
            if (hoverRegion) setHoverRegion(null);
            return;
          }
          setHoverRegion({
            id: classifyLunarRegion(hit.latDeg, hit.lonDegEast),
            latDeg: hit.latDeg,
            lonDegEast: hit.lonDegEast,
            x: e.clientX,
            y: e.clientY,
          });
        }}
        onPointerLeave={() => {
          downPtRef.current = null;
          if (hoverRegion) setHoverRegion(null);
        }}
        onPointerDown={(e) => {
          downPtRef.current = { x: e.clientX, y: e.clientY };
          if (hoverRegion) setHoverRegion(null);
        }}
        onPointerUp={(e) => {
          const down = downPtRef.current;
          downPtRef.current = null;
          if (!down || !entered || systemScale || !onAddUserPin) return;
          if (!pinMode && !e.shiftKey) return;
          if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) return;
          const hit = sceneRef.current?.raycastAt(e.clientX, e.clientY);
          if (!hit) return;
          const ok = onAddUserPin(hit);
          if (ok) {
            setPinNotice(null);
          } else {
            setPinNotice(`Maximum ${maxUserPins} pins — remove one to add another.`);
          }
        }}
      />
      <canvas ref={regionsCanvas} className="mv-regions" aria-hidden="true" />
      <canvas ref={trailsCanvas} className="mv-trails" aria-hidden="true" />

      <div className="mv-features" aria-hidden="true">
        {LUNAR_FEATURES.map((f) => (
          <span
            key={f.id}
            ref={(el) => {
              if (el) featureEls.current.set(f.id, el);
              else featureEls.current.delete(f.id);
            }}
            className="mv-feature"
            data-hidden="true"
          >
            {f.name}
          </span>
        ))}
      </div>

      <div className="mv-pins" aria-hidden={!entered}>
        {(sites ?? []).map((s) => (
          <button
            key={s.id}
            type="button"
            className="mv-pin"
            tabIndex={entered ? 0 : -1}
            data-tier={s.tier === 'geometric' ? 'geometric' : 'terrain'}
            data-user-pin={userPinIds?.has(s.id) ? 'true' : undefined}
            data-selected={s.id === selectedId}
            data-compare={compare?.sites.some((c) => c.id === s.id) ? 'true' : undefined}
            data-outcome={outcomes?.[s.id]}
            data-hidden="true"
            aria-pressed={s.id === selectedId}
            aria-label={`${s.name}. ${TIER_LABEL[s.tier]}.${outcomes?.[s.id] ? ` ${outcomes[s.id]} for your answers or profile.` : ''}`}
            ref={(el) => {
              if (el) pinEls.current.set(s.id, el);
              else pinEls.current.delete(s.id);
            }}
            onClick={(e) => (compare && (comparePickMode || e.ctrlKey || e.metaKey) ? compare.onToggle(s.id) : select(s))}
          >
            <span className="mv-pin__ring" aria-hidden="true" />
            <span className="mv-pin__label" aria-hidden="true">
              <span className="mv-pin__name">{shortName(s.name)}</span>
              <span className="mv-pin__tier">{TIER_LABEL[s.tier]}</span>
              {outcomes?.[s.id] && <span className="mv-pin__outcome">{outcomes[s.id]}</span>}
            </span>
          </button>
        ))}
      </div>

      <div className="mv-loading" aria-hidden={ready}>
        {dataError ?? 'Loading'}
      </div>

      <div className="mv-chrome">
        <header className="mv-title" aria-hidden={entered}>
          <span className="mv-title__tick" aria-hidden="true" />
          <h1 className="mv-title__mark">CeyNova</h1>
          <p className="mv-title__sub">Lunar Landing Site Navigator</p>
          {onEnter && (
            <button type="button" className="mv-enter" tabIndex={entered ? -1 : 0} onClick={() => onEnter()}>
              Enter
            </button>
          )}
        </header>

        {entered && (
          <nav className="mv-header" aria-label="Systems and panels">
            <button
              type="button"
              className="mv-header__brand"
              onClick={onLanding}
              disabled={!onLanding}
              aria-label="Return to landing"
            >
              <img
                className="mv-header__logo"
                src={`${import.meta.env.BASE_URL}brand/ceynova-emblem-transparent.svg`}
                alt=""
                aria-hidden="true"
              />
              <span className="mv-header__name">CeyNova</span>
            </button>
            <div className="mv-header__group" role="group" aria-label="3D scales">
              <button
                type="button"
                className="mv-nav"
                aria-current={systemScale ? undefined : 'page'}
                disabled={!onSystemScale}
                onClick={() => onSystemScale?.(false)}
              >
                Moon
              </button>
              <button
                type="button"
                className="mv-nav"
                aria-current={systemScale ? 'page' : undefined}
                disabled={!onSystemScale}
                onClick={() => onSystemScale?.(true)}
              >
                System
              </button>
            </div>
            <span className="mv-header__sep" aria-hidden="true" />
            {workspace && (
              <ShellNav workspace={workspace} showTimeline={Boolean(showTimeline)} onToggleTimeline={onToggleTimeline} onTour={() => setTourOpen(true)} menuOnly={Boolean(workspace.screen) && !workspace.planPage} />
            )}
          </nav>
        )}

        {entered && (
          <dl className="mv-meta">
            <div>
              <dt>Time</dt>
              <dd>
                <span ref={timeEl}>—</span>
              </dd>
            </div>
            <div>
              <dt>
                Sub-solar point <SourceTag source="derived" />
              </dt>
              <dd>
                <span ref={sunEl}>—</span>
              </dd>
            </div>
            <div>
              <dt>Scale</dt>
              <dd>{systemScale ? 'System scale' : 'Moon scale'}</dd>
            </div>
          </dl>
        )}

        {entered && systemScale && (
          <p className="mv-ntsl" role="note">
            Scaled 6× for visibility: the Moon and Earth are drawn at 6× their true size relative to their orbital distance. The Sun is far beyond the frame; its direction and the lighting are real.
          </p>
        )}

        {entered && !selected && !systemScale && (
          <p className="mv-hint">Drag to orbit · Scroll or pinch to zoom · Select a pin · Space plays or pauses · H hides the interface</p>
        )}

        {entered && !systemScale && chrome && hoverRegion && !workspace?.screen && !workspace?.planPage && (
          <aside
            className="mv-region-pop"
            role="status"
            aria-live="off"
            style={{
              left: `${Math.min(hoverRegion.x + 16, window.innerWidth - 264)}px`,
              top: `${Math.max(72, Math.min(hoverRegion.y + 16, window.innerHeight - 130))}px`,
            }}
          >
            <div className="mv-region-pop__head">
              <span className="mv-region-pop__name">{LUNAR_REGIONS[hoverRegion.id].label}</span>
              <span className="mv-region-pop__range">{LUNAR_REGIONS[hoverRegion.id].range}</span>
            </div>
            <p className="mv-region-pop__desc">{LUNAR_REGIONS[hoverRegion.id].summary}</p>
            <p className="mv-region-pop__coords">
              {formatLat(hoverRegion.latDeg)} · {formatLonEast(hoverRegion.lonDegEast)}
            </p>
          </aside>
        )}

        <p className="mv-credit">
          Moon imagery: NASA Scientific Visualization Studio, CGI Moon Kit (LROC, LOLA). Lighting is illustrative.
        </p>

        {entered && workspace?.screen && !workspace.planPage && <Journey workspace={workspace} hasSite={Boolean(selected)} reservedBottom={reserve.left} />}

        {entered && !(workspace?.screen && !workspace.planPage) && (
          <PanelManager controller={panelManager} items={panelItems} open={Boolean(selected) || (workspaceItems?.length ?? 0) > 0} />
        )}

        <FeatureTour open={entered && tourOpen} onClose={closeTour} />

        {entered && !systemScale && compare && (
          <CompareTray
            sites={compare.sites}
            max={compare.max}
            picking={comparePickMode}
            onDonePicking={() => setComparePickMode(false)}
            onOpen={() => { setComparePickMode(false); compare.onOpen(); }}
            onRemove={compare.onToggle}
            onClear={() => { setComparePickMode(false); compare.onClear(); }}
          />
        )}

        {entered && (
          <PlayExtrasContext.Provider
            value={
          <PathsBar
            checked={showPaths}
            onChange={setShowPaths}
            extraToggles={systemScale ? [{ label: 'Highlight Moon & Earth', checked: showSystemBodies, onChange: setShowSystemBodies }] : undefined}
            pinning={
              onAddUserPin && !systemScale
                ? {
                    active: pinMode,
                    count: userPinIds?.size ?? 0,
                    max: maxUserPins,
                    notice: pinNotice,
                    onToggle: () => {
                      setPinMode((v) => !v);
                      setPinNotice(null);
                    },
                    onClear: onClearUserPins
                      ? () => {
                          onClearUserPins();
                          setPinNotice(null);
                        }
                      : undefined,
                  }
                : undefined
            }
            comparing={
              compare && !systemScale
                ? {
                    active: comparePickMode,
                    count: compare.sites.length,
                    onClick: () => {
                      if (compare.sites.length >= 2 && !comparePickMode) {
                        compare.onOpen();
                      } else {
                        setComparePickMode((v) => !v);
                      }
                    },
                  }
                : undefined
            }
          />
        
            }
          >
            {children}
          </PlayExtrasContext.Provider>
        )}
      </div>
    </main>
  );
}
