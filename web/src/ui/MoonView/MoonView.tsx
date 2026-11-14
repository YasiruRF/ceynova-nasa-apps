import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { ClockStore } from '../../core/clock';
import { sampleAt } from '../../core/ephemeris';
import type { Site } from '../../core/types';
import {
  MoonScene,
  frameInputsFromSample,
  latLonFromUnit,
  placePins,
  visibleLabels,
} from '../../gl/scenes/moon';
import { Chip, Panel, SourceTag } from '../components';
import { useClockFrame } from '../useClock';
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
  /** plain-language problem with the data, or null */
  dataError: string | null;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** Extra interface drawn over the scene (time controls and later panels). */
  children?: ReactNode;
}

/**
 * Moon-scale view (T4.3): the lit Moon, a pin for every catalogue site with its tier
 * badge, and a card for the selected site. Per-frame work (pin positions, clock text)
 * is written straight to the DOM; React state holds only the selection.
 */
export function MoonView({ clock, sites, ephemerisReady, dataError, selectedId, onSelect, children }: MoonViewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<MoonScene | null>(null);
  const pinEls = useRef(new Map<string, HTMLButtonElement>());
  const timeEl = useRef<HTMLSpanElement>(null);
  const sunEl = useRef<HTMLSpanElement>(null);
  const sitesRef = useRef<Site[]>([]);
  const selectedRef = useRef<string | null>(null);

  const [glError, setGlError] = useState<string | null>(null);
  const [texturesReady, setTexturesReady] = useState(false);
  const [chrome, setChrome] = useState(true);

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
        const placed = placePins(sitesRef.current, cam, w / h);
        const labels = visibleLabels(placed, w, h, selectedRef.current);
        for (const p of placed) {
          const el = pinEls.current.get(p.id);
          if (!el) continue;
          el.style.transform = `translate3d(${(p.x * w).toFixed(1)}px, ${(p.y * h).toFixed(1)}px, 0)`;
          el.dataset.hidden = String(!p.visible);
          el.dataset.label = String(labels.has(p.id));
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
      .catch((err: Error) => alive && setGlError(`Moon imagery could not be loaded: ${err.message}`));
    return () => {
      alive = false;
      sceneRef.current = null;
      scene.dispose();
    };
  }, []);

  /** Feed the renderer and the clock readouts. Runs outside React. */
  const push = (tMs: number) => {
    if (!ephemerisReady) return;
    let sample;
    try {
      sample = sampleAt(tMs);
    } catch {
      return; // outside the loaded range: keep the last frame, invent nothing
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

  // Pins are laid out by the scene's frame callback, so ask for a frame when they change.
  useEffect(() => {
    sceneRef.current?.invalidate();
  }, [sites, selectedId, chrome]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'h' || e.key === 'H') setChrome((c) => !c);
      if (e.key === 'Escape') onSelectRef.current(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const select = (site: Site) => {
    onSelect(site.id);
    sceneRef.current?.flyTo(site.latDeg, site.lonDegEast);
  };

  const ready = texturesReady && ephemerisReady && sites !== null;
  const tag = selected ? coordSourceTag(selected) : null;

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
    <main className="mv" data-ready={ready} data-chrome={chrome}>
      <canvas ref={canvasRef} className="mv-canvas" aria-label="The Moon with landing-site pins. Drag to orbit." />

      <div className="mv-pins">
        {(sites ?? []).map((s) => (
          <button
            key={s.id}
            type="button"
            className="mv-pin"
            data-tier={s.tier === 'geometric' ? 'geometric' : 'terrain'}
            data-selected={s.id === selectedId}
            data-hidden="true"
            aria-pressed={s.id === selectedId}
            aria-label={`${s.name}. ${TIER_LABEL[s.tier]}`}
            ref={(el) => {
              if (el) pinEls.current.set(s.id, el);
              else pinEls.current.delete(s.id);
            }}
            onClick={() => select(s)}
          >
            <span className="mv-pin__ring" aria-hidden="true" />
            <span className="mv-pin__label" aria-hidden="true">
              <span className="mv-pin__name">{shortName(s.name)}</span>
              <span className="mv-pin__tier">{TIER_LABEL[s.tier]}</span>
            </span>
          </button>
        ))}
      </div>

      <div className="mv-loading" aria-hidden={ready}>
        {dataError ?? 'Loading'}
      </div>

      <div className="mv-chrome">
        <header className="mv-title">
          <span className="mv-title__tick" aria-hidden="true" />
          <h1 className="mv-title__mark">CeyNova</h1>
          <p className="mv-title__sub">Lunar Landing Site Navigator</p>
        </header>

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
            <dd>Moon scale</dd>
          </div>
        </dl>

        <p className="mv-hint">Drag to orbit · Scroll or pinch to zoom · Select a pin · Space plays or pauses · H hides the interface</p>

        <p className="mv-credit">
          Moon imagery: NASA Scientific Visualization Studio, CGI Moon Kit (LROC, LOLA). Lighting is illustrative.
        </p>

        {selected && (
          <aside className="mv-card" aria-live="polite">
            <Panel title={selected.name}>
              <div className="mv-card__chips">
                <Chip>{TIER_LABEL[selected.tier]}</Chip>
                {!selected.verified && <Chip>Coordinates not yet double-checked</Chip>}
              </div>
              <dl className="mv-card__grid">
                <dt>Latitude</dt>
                <dd>{formatLat(selected.latDeg)}</dd>
                <dt>East longitude</dt>
                <dd>{formatLonEast(selected.lonDegEast)}</dd>
                <dt>Point</dt>
                <dd>
                  {coordKindLabel(selected.coordKind)} {tag && <SourceTag source={tag} />}
                </dd>
                <dt>Source</dt>
                <dd className="mv-card__source">{selected.coordSource}</dd>
              </dl>
              {selected.coordNote && (
                <details className="mv-card__note">
                  <summary>How this point was chosen</summary>
                  <p>{selected.coordNote}</p>
                </details>
              )}
              <div className="mv-card__actions">
                <Chip onClick={() => sceneRef.current?.flyTo(selected.latDeg, selected.lonDegEast)}>Centre on site</Chip>
                <Chip
                  onClick={() => {
                    onSelect(null);
                    sceneRef.current?.resetView();
                  }}
                >
                  Reset view
                </Chip>
              </div>
            </Panel>
          </aside>
        )}

        {children}
      </div>
    </main>
  );
}
