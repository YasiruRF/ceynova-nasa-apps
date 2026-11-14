import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { ClockStore } from '../../core/clock';
import { MARGIN_DEG } from '../../core/config';
import { sampleAt } from '../../core/ephemeris';
import { siteFrame, skyOf } from '../../core/geometry';
import type { HorizonProfile, Site } from '../../core/types';
import { frameInputsFromSample } from '../../gl/scenes/moon';
import { SiteScene, placeCompassLabels } from '../../gl/scenes/site';
import { Chip, SourceTag } from '../components';
import { TIER_LABEL, formatLat, formatLonEast, formatUtc } from '../MoonView/labels';
import { useClockFrame } from '../useClock';
import './SiteView.css';

export interface SiteViewProps {
  clock: ClockStore;
  site: Site;
  horizon: HorizonProfile | null;
  horizonLoading?: boolean;
  ephemerisReady: boolean;
  dataError: string | null;
  onBackToMoon: () => void;
  showTimeline?: boolean;
  onToggleTimeline?: () => void;
  children?: ReactNode;
}

const COMPASS_KEYS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;

export function SiteView({
  clock,
  site,
  horizon,
  horizonLoading = false,
  ephemerisReady,
  dataError,
  onBackToMoon,
  showTimeline = false,
  onToggleTimeline,
  children,
}: SiteViewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<SiteScene | null>(null);
  const compassEls = useRef(new Map<string, HTMLSpanElement>());
  const timeEl = useRef<HTMLSpanElement>(null);
  const sunSkyEl = useRef<HTMLSpanElement>(null);
  const earthSkyEl = useRef<HTMLSpanElement>(null);
  const siteRef = useRef(site);
  siteRef.current = site;

  const [glError, setGlError] = useState<string | null>(null);
  const [texturesReady, setTexturesReady] = useState(false);
  const [exag, setExag] = useState(false);
  const [chrome, setChrome] = useState(true);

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
    scene.setSite(site, horizon?.observerHeightM ?? 2);
    scene.setHorizon(horizon);
    scene.setMarginDeg(MARGIN_DEG[site.tier]);
  }, [site, horizon]);

  useEffect(() => {
    sceneRef.current?.setExag(exag ? 6 : 1);
  }, [exag]);

  const push = (tMs: number) => {
    if (!ephemerisReady) return;
    let sample;
    try {
      sample = sampleAt(tMs);
    } catch {
      return;
    }
    sceneRef.current?.setFrame(frameInputsFromSample(sample, performance.now() / 1000));
    if (timeEl.current) timeEl.current.textContent = formatUtc(tMs);
    const heightM = horizon?.observerHeightM ?? 2;
    if (sunSkyEl.current) {
      const s = skyOf('sun', sample, siteRef.current, heightM);
      sunSkyEl.current.textContent = `Az ${s.azDeg.toFixed(1)}° · El ${s.elDeg.toFixed(2)}°`;
    }
    if (earthSkyEl.current) {
      const e = skyOf('earth', sample, siteRef.current, heightM);
      earthSkyEl.current.textContent = `Az ${e.azDeg.toFixed(1)}° · El ${e.elDeg.toFixed(2)}°`;
    }
  };
  useClockFrame(clock, push);
  useEffect(() => {
    push(clock.getTimeMs());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ephemerisReady, texturesReady, site, horizon]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'h' || e.key === 'H') setChrome((c) => !c);
      if (e.key === 'Escape') onBackRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const isGeometric = horizon === null || horizon.resolutionM === null || site.tier === 'geometric';
  const ready = texturesReady && ephemerisReady && !horizonLoading;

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

      <div className="mv-loading" aria-hidden={ready}>
        {dataError ?? 'Loading'}
      </div>

      <div className="mv-chrome">
        <nav className="mv-header" aria-label="Systems and panels">
          <span className="mv-header__brand">
            <span className="mv-header__dot" aria-hidden="true" />
            CeyNova
          </span>
          <div className="mv-header__group" role="group" aria-label="3D scales">
            <button type="button" className="mv-nav" onClick={onBackToMoon}>
              Moon
            </button>
            <button type="button" className="mv-nav" disabled title="Planned (T4.4)">
              System
            </button>
            <button type="button" className="mv-nav" aria-current="page">
              Site Sky
            </button>
          </div>
          <span className="mv-header__sep" aria-hidden="true" />
          <div className="mv-header__group" role="group" aria-label="Sky view controls">
            <button
              type="button"
              className="mv-nav"
              aria-pressed={exag}
              onClick={() => setExag((v) => !v)}
              title="Exaggerate Sun and Earth disc angular size"
            >
              {exag ? 'Discs 6×' : 'True scale 1×'}
            </button>
            {onToggleTimeline && (
              <button
                type="button"
                className="mv-nav"
                aria-pressed={showTimeline}
                onClick={onToggleTimeline}
              >
                Timeline
              </button>
            )}
            <button type="button" className="mv-nav" onClick={() => sceneRef.current?.resetView()}>
              Reset view
            </button>
          </div>
        </nav>

        <aside className="sv-badge" aria-label="Active landing site">
          <p className="sv-badge__name">{site.name}</p>
          <div className="sv-badge__row">
            <Chip>{isGeometric ? 'Geometric (flat 0° horizon)' : TIER_LABEL[site.tier]}</Chip>
            <SourceTag source={isGeometric ? 'assumption' : 'nasa'} />
          </div>
          <div className="sv-badge__row">
            <Chip>{formatLat(site.latDeg)}</Chip>
            <Chip>{formatLonEast(site.lonDegEast)}</Chip>
          </div>
        </aside>

        <dl className="mv-meta">
          <div>
            <dt>Time</dt>
            <dd>
              <span ref={timeEl}>—</span>
            </dd>
          </div>
          <div>
            <dt>
              Sun <SourceTag source="derived" />
            </dt>
            <dd>
              <span ref={sunSkyEl}>—</span>
            </dd>
          </div>
          <div>
            <dt>
              Earth <SourceTag source="derived" />
            </dt>
            <dd>
              <span ref={earthSkyEl}>—</span>
            </dd>
          </div>
          <div>
            <dt>Scale</dt>
            <dd>{exag ? 'Site sky (6× discs)' : 'Site sky (1× true)'}</dd>
          </div>
        </dl>

        <p className="mv-hint">
          Drag to look around · Scroll or pinch to zoom · Esc returns to Moon · Space plays or pauses · H hides the interface
        </p>

        {children}
      </div>
    </main>
  );
}
