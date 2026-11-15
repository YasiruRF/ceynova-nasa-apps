import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import type { ClockStore } from '../../core/clock';
import { MARGIN_DEG } from '../../core/config';
import { availableSample } from '../../data/ephemerisYears';
import { tierOf } from '../../data/science';
import { readoutForProfile, formatAz, formatSigned } from '../Readouts/readoutData';
import { siteFrame, skyOf } from '../../core/geometry';
import { resolveObserverAltitudeM } from '../../core/observer';
import type { HorizonProfile, Site } from '../../core/types';
import { frameInputsFromSample } from '../../gl/scenes/moon';
import { SiteScene, placeCompassLabels, projectSky } from '../../gl/scenes/site';
import { Chip, SourceTag } from '../components';
import { ShellNav } from '../ShellNav/ShellNav';
import { FeatureTour, type TourStep } from '../Tour/FeatureTour';
import '../ShellNav/ShellNav.css';
import { PathsBar } from '../MoonView/PathsToggle';
import { PlayExtrasContext } from '../TimeControls/TimeControls';
import { WORKSPACE_PANELS, type WorkspaceBinding } from '../Workspace/workspace';
import { TIER_LABEL, formatLat, formatLonEast, formatUtc } from '../MoonView/labels';
import { useClockFrame } from '../useClock';
import { STATE_TEXT, formatDuration, missionProgress, type RowState } from './missionProgress';
import type { TimelineData } from '../Timeline/timelineLayout';
import { TRACK_SPAN_MS, TRACK_STEP_MS, buildPaths, closeLoop, type SkyPoint } from './skyTrack';
import './SiteView.css';

export interface SiteViewProps {
  clock: ClockStore;
  site: Site;
  horizon: HorizonProfile | null;
  horizonLoading?: boolean;
  horizonReason?: string | null;
  ephemerisReady: boolean;
  dataError: string | null;
  onBackToMoon: () => void;
  onLanding?: () => void;
  showTimeline?: boolean;
  onToggleTimeline?: () => void;
  /** Scenario window and computed intervals; drives the mission progress card. */
  mission?: TimelineData | null;
  /** The app's panels. Everything shown in this view opens the panel that holds its data. */
  workspace?: WorkspaceBinding;
  children?: ReactNode;
}

type Tracks = { key: string; sun: SkyPoint[]; earth: SkyPoint[] };

const COMPASS_KEYS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;
const SITE_TOUR_STORAGE_KEY = 'ceynova.siteTour.done';
const SITE_TOUR_STEPS: readonly TourStep[] = [
  {
    selector: '.sv-canvas',
    title: 'First-Person Sky & Horizon',
    body: 'Drag to look around 360° from the landing site. Hills and crater rims block sunlight and Earth exactly as measured by lunar elevation data.',
  },
  {
    selector: '.mv-header__group[aria-label="3D scales"]',
    title: 'Return to Moon',
    body: 'Click "← Return to Moon" anytime to leave this landing site and return to the global 3D Moon view.',
  },
  {
    selector: '.sv-side-compass',
    title: 'Movable Compass',
    body: 'Drag this compass anywhere on screen to keep it out of your way, or click it to inspect the Sky Path panel.',
  },
  {
    selector: '.mv-header__group[aria-label="Sky view controls"]',
    title: 'Sky Controls & Data',
    body: 'Face the Sun or Earth in one click, exaggerate disc sizes (6×), open the Timeline, or use Data to inspect any panel.',
  },
  {
    selector: '.mv-meta',
    title: 'Live Sun & Earth Readout',
    body: 'Shows the current UTC time and the exact azimuth and elevation of the Sun and Earth above the local horizon.',
  },
  {
    selector: '.tc',
    title: 'Time & Window Controls',
    body: 'Play, pause, or scrub across lunar days to watch the Sun and Earth move across the horizon.',
  },
];

export function SiteView({
  clock,
  site,
  horizon,
  horizonLoading = false,
  horizonReason = null,
  ephemerisReady,
  dataError,
  onBackToMoon,
  onLanding,
  showTimeline = false,
  onToggleTimeline,
  mission = null,
  workspace,
  children,
}: SiteViewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<SiteScene | null>(null);
  const compassEls = useRef(new Map<string, HTMLSpanElement>());
  const dialEl = useRef<SVGSVGElement>(null);
  const headingEl = useRef<HTMLParagraphElement>(null);
  const poleEl = useRef<HTMLParagraphElement>(null);
  const timeEl = useRef<HTMLSpanElement>(null);
  const sunSkyEl = useRef<HTMLSpanElement>(null);
  const earthSkyEl = useRef<HTMLSpanElement>(null);
  const siteRef = useRef(site);
  siteRef.current = site;
  const tracksRef = useRef<Tracks | null>(null);
  const pathEls = useRef<Record<string, SVGPathElement | null>>({});
  const showRef = useRef({ sun: false, earth: false });
  const missionRef = useRef(mission);
  missionRef.current = mission;
  const mpEls = useRef<Record<string, HTMLElement | null>>({});

  const [glError, setGlError] = useState<string | null>(null);
  const [texturesReady, setTexturesReady] = useState(false);
  const [exag, setExag] = useState(false);
  const [chrome, setChrome] = useState(true);
  const [lander, setLander] = useState(true);
  const [sunPath, setSunPath] = useState(false);
  const [earthPath, setEarthPath] = useState(false);
  showRef.current = { sun: sunPath, earth: earthPath };

  const [tourOpen, setTourOpen] = useState(() => {
    try {
      return !localStorage.getItem(SITE_TOUR_STORAGE_KEY);
    } catch {
      return false;
    }
  });
  const closeTour = () => {
    setTourOpen(false);
    try {
      localStorage.setItem(SITE_TOUR_STORAGE_KEY, '1');
    } catch {
      // Ignore storage access errors in restricted contexts.
    }
  };

  const [compassPos, setCompassPos] = useState<{ x: number; y: number } | null>(null);
  const [compassDragging, setCompassDragging] = useState(false);
  const compassDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    width: number;
    height: number;
    moved: boolean;
  } | null>(null);
  const compassSuppressClick = useRef(false);

  const onCompassPointerDown = (e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const rect = e.currentTarget.getBoundingClientRect();
    compassDragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: rect.left,
      originY: rect.top,
      width: rect.width,
      height: rect.height,
      moved: false,
    };
    setCompassDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onCompassPointerMove = (e: ReactPointerEvent<HTMLElement>) => {
    const drag = compassDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) > 4) drag.moved = true;
    if (!drag.moved) return;
    const x = Math.max(8, Math.min(window.innerWidth - drag.width - 8, drag.originX + dx));
    const y = Math.max(8, Math.min(window.innerHeight - drag.height - 8, drag.originY + dy));
    setCompassPos({ x, y });
  };

  const onCompassPointerUp = (e: ReactPointerEvent<HTMLElement>) => {
    const drag = compassDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    compassSuppressClick.current = drag.moved;
    compassDragRef.current = null;
    setCompassDragging(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  // Every value on screen can be called up: it opens the panel that holds its full data, in a drawer beside the sky.
  const call = (id: string, label: string) =>
    workspace
      ? {
          role: 'button' as const,
          tabIndex: 0,
          title: label + ': open the full data',
          'data-callable': true,
          onClick: () => workspace.show(id),
          onKeyDown: (e: React.KeyboardEvent) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              workspace.show(id);
            }
          },
        }
      : {};
  const activeId = workspace ? [...workspace.open].find((id) => id !== 'pagemain' && id !== 'advisor') : undefined;
  const drawer = activeId ? workspace?.items.find((i) => i.id === activeId) : undefined;
  const drawerTitle = WORKSPACE_PANELS.find((p) => p.id === activeId)?.title ?? '';

  const onBackRef = useRef(onBackToMoon);
  onBackRef.current = onBackToMoon;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const coarse = window.matchMedia('(pointer: coarse)').matches;
    const q = new URLSearchParams(window.location.search).get('q');
    const made = SiteScene.create(canvas, {
      tier: q === 'high' || q === 'low' ? q : coarse ? 'low' : 'high',
      onFrame: (cam, w, h) => {
        const frame = siteFrame(siteRef.current.latDeg, siteRef.current.lonDegEast);
        const labels = placeCompassLabels(frame, cam, w / h);
        for (const l of labels) {
          const el = compassEls.current.get(l.label);
          if (!el) continue;
          el.style.transform = `translate3d(${(l.x * w).toFixed(1)}px, ${(l.y * h).toFixed(1)}px, 0)`;
          el.dataset.hidden = String(!l.visible);
        }
        const tracks = tracksRef.current;
        const show = showRef.current;
        const aspect = w / h;
        const project = (az: number, el: number) => projectSky(frame, cam, aspect, az, el);
        for (const body of ['sun', 'earth'] as const) {
          const on = show[body] && tracks !== null;
          const d = on ? buildPaths(tracks[body], project, w, h) : { above: '', below: '' };
          pathEls.current[`${body}-above`]?.setAttribute('d', d.above);
          pathEls.current[`${body}-below`]?.setAttribute('d', d.below);
        }
        const yawDeg = sceneRef.current?.getView().yawDeg ?? 180;
        if (dialEl.current) {
          dialEl.current.style.transform = `rotate(${(-yawDeg).toFixed(1)}deg)`;
        }
        if (headingEl.current) {
          const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
          const cardinal = dirs[Math.round(yawDeg / 45) % 8];
          headingEl.current.textContent = `${Math.round(yawDeg)}° ${cardinal}`;
        }
        if (poleEl.current) {
          const southSite = siteRef.current.latDeg < 0;
          const distToN = Math.min(yawDeg, 360 - yawDeg);
          const distToS = Math.abs(yawDeg - 180);
          if (distToS <= 55) {
            poleEl.current.textContent = southSite ? 'Facing S Pole' : 'Facing South';
          } else if (distToN <= 55) {
            poleEl.current.textContent = southSite ? 'Facing N / Equator' : 'Facing N Pole';
          } else {
            poleEl.current.textContent = yawDeg < 180 ? 'Facing East' : 'Facing West';
          }
        }
      },
    });
    if ('error' in made) {
      setGlError(made.error);
      return;
    }
    const scene = made.scene;
    sceneRef.current = scene;
    let alive = true;
    scene
      .loadTextures(import.meta.env.BASE_URL)
      .then(() => alive && setTexturesReady(true))
      .catch((err: Error) => alive && setGlError(`Imagery could not be loaded: ${err.message}`));
    return () => {
      alive = false;
      sceneRef.current = null;
      scene.dispose();
    };
  }, []);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    tracksRef.current = null; // Profile/height/coordinates are scientific cache inputs too.
    if (!horizon) return; // Loading is not an intentional geometric calculation.
    const altitudeM = resolveObserverAltitudeM(site, horizon, horizon.observerHeightM);
    scene.setSite(site, altitudeM);
    scene.setHorizon(horizon);
    scene.setMarginDeg(MARGIN_DEG[tierOf(horizon)]);
    scene.setLander(lander, horizon.observerHeightM);
  }, [site, horizon, lander]);

  useEffect(() => {
    sceneRef.current?.setExag(exag ? 6 : 1);
  }, [exag]);

  const push = (tMs: number) => {
    const sample = ephemerisReady ? availableSample(tMs) : null;
    if (timeEl.current) timeEl.current.textContent = formatUtc(tMs);
    const currentSite = siteRef.current;
    if (!sample || !horizon) {
      const text = !ephemerisReady || !horizon ? 'Loading scientific data...' : 'Data unavailable at this time';
      if (sunSkyEl.current) sunSkyEl.current.textContent = text;
      if (earthSkyEl.current) earthSkyEl.current.textContent = text;
      tracksRef.current = null;
      for (const path of Object.values(pathEls.current)) path?.setAttribute('d', '');
      for (const key of ['sun', 'earth', 'both']) {
        const el = mpEls.current[key];
        if (el) { el.textContent = 'No data'; el.dataset.state = 'nodata'; }
      }
      return;
    }
    sceneRef.current?.setFrame(frameInputsFromSample(sample, performance.now() / 1000));
    const altitudeM = resolveObserverAltitudeM(currentSite, horizon, horizon.observerHeightM);
    const mp = missionRef.current ? missionProgress(missionRef.current, tMs) : null;
    const set = (k: string, text: string, state?: RowState) => {
      const el = mpEls.current[k];
      if (!el) return;
      el.textContent = text;
      if (state) el.dataset.state = state;
    };
    if (mp) {
      const bar = mpEls.current.bar;
      if (bar) bar.style.transform = `scaleX(${mp.fraction.toFixed(4)})`;
      set('day', `Day ${mp.day} of ${mp.totalDays}`);
      set('left', `${formatDuration(mp.remainingMs)} left`);
      set('sun', STATE_TEXT[mp.sun], mp.sun);
      set('earth', STATE_TEXT[mp.earth], mp.earth);
      set('both', STATE_TEXT[mp.both], mp.both);
      set('bothSoFar', formatDuration(mp.bothClearSoFarMs));
    }
    if (showRef.current.sun || showRef.current.earth) {
      const key = `${currentSite.id}|${currentSite.latDeg}|${currentSite.lonDegEast}|${horizon.landerClass}|${altitudeM}|${Math.round(tMs / (12 * 3_600_000))}`;
      if (tracksRef.current?.key !== key) {
        const trackOf = (body: 'sun' | 'earth'): SkyPoint[] => {
          const pts: SkyPoint[] = [];
          for (let t = tMs - TRACK_SPAN_MS / 2; t <= tMs + TRACK_SPAN_MS / 2; t += TRACK_STEP_MS) {
            const at = availableSample(t);
            pts.push(at ? skyOf(body, at, currentSite, altitudeM) : { azDeg: NaN, elDeg: NaN });
          }
          return closeLoop(pts);
        };
        tracksRef.current = { key, sun: trackOf('sun'), earth: trackOf('earth') };
        sceneRef.current?.invalidate();
      }
    }
    const readout = readoutForProfile(sample, currentSite, horizon);
    for (const body of ['sun', 'earth'] as const) {
      const el = body === 'sun' ? sunSkyEl.current : earthSkyEl.current;
      const r = readout[body];
      if (el) el.textContent = `Az ${formatAz(r.azDeg)} / El ${formatSigned(r.elDeg)} / Clearance ${r.clearanceDeg === null ? 'unknown' : formatSigned(r.clearanceDeg)} / ${r.state}`;
    }
  };
  // Turns the camera to where the Sun or Earth is right now; below the horizon it looks along the skyline.
  const lookAt = (body: 'sun' | 'earth') => {
    const sample = availableSample(clock.getTimeMs());
    if (!sample || !horizon) return;
    const p = skyOf(body, sample, site, resolveObserverAltitudeM(site, horizon, horizon.observerHeightM));
    if (Number.isFinite(p.azDeg)) sceneRef.current?.setView({ yawDeg: p.azDeg, pitchDeg: Math.max(0, p.elDeg) });
  };
  useClockFrame(clock, push);
  useEffect(() => {
    push(clock.getTimeMs());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ephemerisReady, texturesReady, site, horizon, sunPath, earthPath, mission]);

  useEffect(() => {
    sceneRef.current?.invalidate();
  }, [sunPath, earthPath]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'h' || e.key === 'H') setChrome((c) => !c);
      if (e.key === 'Escape') onBackRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const isGeometric = horizon?.resolutionM === null;
  const ready = texturesReady && ephemerisReady && Boolean(horizon) && !horizonLoading;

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
    <main className="mv" data-ready={ready} data-chrome={chrome} data-entered="true">
      <canvas ref={canvasRef} className="mv-canvas" aria-label="First-person site sky view. Drag to look around." />

      <div className="sv-compass" aria-hidden="true">
        {COMPASS_KEYS.map((key) => (
          <span
            key={key}
            className="sv-compass__label"
            data-cardinal={key.length === 1}
            data-hidden="true"
            ref={(el) => {
              if (el) compassEls.current.set(key, el);
              else compassEls.current.delete(key);
            }}
          >
            {key}
          </span>
        ))}
      </div>

      <svg className="sv-paths" aria-hidden="true">
        {(['sun', 'earth'] as const).map((body) => (
          <g key={body} className={`sv-path sv-path--${body}`}>
            <path ref={(el) => { pathEls.current[`${body}-above`] = el; }} className="sv-path__above" />
            <path ref={(el) => { pathEls.current[`${body}-below`] = el; }} className="sv-path__below" />
          </g>
        ))}
      </svg>

      <div className="mv-loading" aria-hidden={ready}>
        {dataError ?? 'Loading'}
      </div>

      <div className="mv-chrome">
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
            <button type="button" className="mv-nav" onClick={onBackToMoon}>
              ← Return to Moon
            </button>
            <button type="button" className="mv-nav" disabled title="Not available in the site view">
              System
            </button>
          </div>
          <span className="mv-header__sep" aria-hidden="true" />
          <div className="mv-header__group" role="group" aria-label="Sky view controls">
            <button
              type="button"
              className="mv-nav sv-hide-phone"
              aria-pressed={exag}
              onClick={() => setExag((v) => !v)}
              title="Exaggerate Sun and Earth disc angular size"
            >
              {exag ? 'Discs 6×' : 'True scale 1×'}
            </button>
            {onToggleTimeline && (
              <button
                type="button"
                className="mv-nav sv-hide-phone"
                aria-pressed={showTimeline}
                onClick={onToggleTimeline}
              >
                Timeline
              </button>
            )}
            <button type="button" className="mv-nav sv-look sv-look--sun" onClick={() => lookAt('sun')} title="Turn to face the Sun">
              Face Sun
            </button>
            <button type="button" className="mv-nav sv-look sv-look--earth" onClick={() => lookAt('earth')} title="Turn to face Earth">
              Face Earth
            </button>
            <button type="button" className="mv-nav" onClick={() => sceneRef.current?.resetView()}>
              Reset view
            </button>
            {workspace && <ShellNav workspace={workspace} showTimeline={false} onTour={() => setTourOpen(true)} menuOnly label="Data" />}
          </div>
        </nav>

        <aside className="sv-badge" aria-label="Active landing site" {...call('method', 'Site, fidelity and sources')}>
          <p className="sv-badge__name">{site.name}</p>
          <div className="sv-badge__row">
            <Chip>{!horizon ? 'Loading selected horizon...' : isGeometric ? 'Geometric (flat 0° horizon)' : TIER_LABEL[tierOf(horizon)]}</Chip>
            {horizon && <SourceTag source={isGeometric ? 'assumption' : 'nasa'} />}
          </div>
          <div className="sv-badge__row">
            <Chip>{formatLat(site.latDeg)}</Chip>
            <Chip>{formatLonEast(site.lonDegEast)}</Chip>
          </div>
          {horizonReason && <p className="ws-note">{horizonReason}</p>}
          <div className="sv-badge__actions">
            <Chip onClick={onBackToMoon}>← Return to Moon</Chip>
          </div>
        </aside>

        {(() => {
          const skyBind = call('skypath', 'Compass and sky paths');
          return (
            <aside
              className="sv-side-compass"
              aria-label="Compass and lunar pole direction"
              data-dragging={compassDragging}
              style={compassPos ? { left: compassPos.x, top: compassPos.y, right: 'auto', transform: 'none' } : undefined}
              onPointerDown={onCompassPointerDown}
              onPointerMove={onCompassPointerMove}
              onPointerUp={onCompassPointerUp}
              onPointerCancel={onCompassPointerUp}
              {...skyBind}
              onClick={
                'onClick' in skyBind && skyBind.onClick
                  ? () => {
                      if (compassSuppressClick.current) {
                        compassSuppressClick.current = false;
                        return;
                      }
                      skyBind.onClick();
                    }
                  : undefined
              }
            >
          <div className="sv-side-compass__dial">
            <span className="sv-side-compass__lubber" aria-hidden="true" />
            <svg
              ref={dialEl}
              className="sv-side-compass__ring"
              viewBox="0 0 100 100"
              aria-hidden="true"
            >
              <circle cx="50" cy="50" r="44" fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="1.5" />
              {/* North Pole (0 deg) */}
              <polygon
                points="50,10 45,22 55,22"
                fill={site.latDeg >= 0 ? '#c1121f' : 'rgba(255,255,255,0.85)'}
              />
              <text x="50" y="34" textAnchor="middle" fill="#ffffff" fontSize="10" fontFamily="JetBrains Mono, monospace">
                N
              </text>
              {/* South Pole (180 deg) */}
              <polygon
                points="50,90 45,78 55,78"
                fill={site.latDeg < 0 ? '#c1121f' : 'rgba(255,255,255,0.55)'}
              />
              <text x="50" y="73" textAnchor="middle" fill="#ffffff" fontSize="10" fontFamily="JetBrains Mono, monospace">
                S
              </text>
              {/* East / West */}
              <text x="86" y="53" textAnchor="middle" fill="rgba(255,255,255,0.65)" fontSize="9" fontFamily="JetBrains Mono, monospace">
                E
              </text>
              <text x="14" y="53" textAnchor="middle" fill="rgba(255,255,255,0.65)" fontSize="9" fontFamily="JetBrains Mono, monospace">
                W
              </text>
            </svg>
          </div>
          <p ref={headingEl} className="sv-side-compass__heading">
            180° S
          </p>
          <p ref={poleEl} className="sv-side-compass__pole">
            {site.latDeg < 0 ? 'Facing S Pole' : 'Facing South'}
          </p>
        </aside>
          );
        })()}

        <dl className="mv-meta">
          <div {...call('date', 'Time and window')}>
            <dt>Time</dt>
            <dd>
              <span ref={timeEl}>—</span>
            </dd>
          </div>
          <div {...call('readouts', 'Sun position and metrics')}>
            <dt>
              Sun <SourceTag source="derived" />
            </dt>
            <dd>
              <span ref={sunSkyEl}>—</span>
            </dd>
          </div>
          <div {...call('readouts', 'Earth position and metrics')}>
            <dt>
              Earth <SourceTag source="derived" />
            </dt>
            <dd>
              <span ref={earthSkyEl}>—</span>
            </dd>
          </div>
          <div {...call('learn', 'Scale and what it means')}>
            <dt>Scale</dt>
            <dd>{exag ? 'Site sky (6× discs)' : 'Site sky (1× true)'}</dd>
          </div>
        </dl>

        {mission && (
          <section className="sv-mission" aria-label="Mission window progress" {...call('chart', 'Mission window clearance')}>
            <p className="sv-mission__title">
              Mission window <SourceTag source="derived" />
            </p>
            <div className="sv-mission__track" role="presentation">
              <span className="sv-mission__fill" ref={(el) => { mpEls.current.bar = el; }} />
            </div>
            <p className="sv-mission__row">
              <span ref={(el) => { mpEls.current.day = el; }}>—</span>
              <span ref={(el) => { mpEls.current.left = el; }}>—</span>
            </p>
            <dl className="sv-mission__states">
              <div><dt>Sun above terrain horizon</dt><dd ref={(el) => { mpEls.current.sun = el; }}>—</dd></div>
              <div><dt>Line of sight to Earth</dt><dd ref={(el) => { mpEls.current.earth = el; }}>—</dd></div>
              <div><dt>Both Sun and Earth visible</dt><dd ref={(el) => { mpEls.current.both = el; }}>—</dd></div>
            </dl>
            <p className="sv-mission__foot">
              Both visible so far: <span ref={(el) => { mpEls.current.bothSoFar = el; }}>—</span>
            </p>
            {lander && (
              <p className="sv-mission__foot">
                Lander: illustrative generic model, not a real spacecraft design <SourceTag source="assumption" />
              </p>
            )}
          </section>
        )}

        <p className="mv-hint">
          Drag to look around · Scroll or pinch to zoom · Esc returns to Moon · Space plays or pauses · H hides the interface
        </p>

        {drawer && (
          <aside className="sv-drawer" aria-label={drawerTitle}>
            <header className="sv-drawer__head">
              <h2 className="sv-drawer__title">{drawerTitle}</h2>
              <button type="button" className="sv-drawer__close" onClick={() => workspace?.toggle(activeId as string)}>
                Close
              </button>
            </header>
            <div className="sv-drawer__body">{drawer.content}</div>
          </aside>
        )}

        <PlayExtrasContext.Provider
          value={
          <PathsBar
          checked={sunPath || earthPath}
          onChange={(on) => {
            setSunPath(on);
            setEarthPath(on);
          }}
          legend={[
            { tone: 'sun', label: 'Sun track over one lunar day' },
            { tone: 'earth', label: 'Earth track over one lunar day' },
          ]}
          extraToggles={[
            {
              label: 'Lander',
              checked: lander,
              onChange: setLander,
              title: 'Show or hide an illustrative lander with solar panels (not a real spacecraft design)',
            },
          ]}
        />
          }
        >
          {children}
        </PlayExtrasContext.Provider>
        <FeatureTour open={tourOpen} onClose={closeTour} steps={SITE_TOUR_STEPS} />
      </div>
    </main>
  );
}
