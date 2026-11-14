import { useEffect, useMemo, useRef, useState } from 'react';
import type { ClockStore } from '../../core/clock';
import { sampleAt } from '../../core/ephemeris';
import type { Site } from '../../core/types';
import { latLonFromUnit } from '../../gl/scenes/moon';
import { SourceTag } from '../components';
import { DataTable } from '../DataTable';
import { formatLat, formatLonEast, formatUtc, shortName } from '../MoonView/labels';
import { smoothly } from '../smooth';
import { useClock } from '../useClock';
import {
  FOCUS_LABEL, SMOOTH_SPHERE_LABEL, centreFor, drawDisc, drawPolar, isLit, polarInsetWanted, summaryLine,
  type CompanionPalette, type Ctx, type Focus, type LatLon, type Marker,
} from './companion';
import '../workspace.css';
import './Companion2D.css';

const DISC = 260;
const INSET = 120;

function readPalette(el: HTMLElement): CompanionPalette {
  const css = getComputedStyle(el);
  const v = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  return {
    lit: '#d9d9de',
    dark: '#0b0b0e',
    line: 'rgba(0,0,0,0.45)',
    text: v('--text-data', '#ffffff'),
    sun: v('--data-sun', '#f59e0b'),
    earth: v('--data-earth', '#38bdf8'),
    site: '#0b0b0e',
  };
}

export interface Companion2DProps {
  clock: ClockStore;
  sites: Site[];
  selected: Site | null;
  ephemerisReady: boolean;
}

/**
 * 2D companion (T4.6): the Moon as a flat disc, centred on the near side, on the Sun or on Earth. It shows
 * which parts of a smooth sphere the Sun lights, the sub-solar and sub-Earth points and the sites, with a
 * south polar inset for a site near the pole. It redraws at about 10 Hz from the clock store.
 */
export function Companion2D({ clock, sites, selected, ephemerisReady }: Companion2DProps) {
  const { tMs } = useClock(clock);
  const [focus, setFocus] = useState<Focus>('moon');
  const discEl = useRef<HTMLCanvasElement>(null);
  const insetEl = useRef<HTMLCanvasElement>(null);
  const palette = useRef<CompanionPalette | null>(null);

  const dirs = useMemo(() => {
    if (!ephemerisReady) return null;
    try {
      const s = sampleAt(tMs);
      return { sun: latLonFromUnit(s.sunUnit), earth: latLonFromUnit(s.earthKm) };
    } catch {
      return null; // the ephemeris year for this time is not loaded
    }
  }, [tMs, ephemerisReady]);

  const showInset = polarInsetWanted(selected);

  useEffect(() => {
    const disc = discEl.current;
    if (!disc || !dirs) return;
    palette.current ??= readPalette(disc);
    const ctx = disc.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (disc.width !== DISC * dpr) {
      disc.width = DISC * dpr;
      disc.height = DISC * dpr;
    }
    const markers: Marker[] = [
      { at: dirs.sun, kind: 'sun' },
      { at: dirs.earth, kind: 'earth' },
      ...sites.filter((s) => s.id !== selected?.id).map((s): Marker => ({ at: s, kind: 'site' })),
      ...(selected ? [{ at: selected, kind: 'selected' as const, label: shortName(selected.name) }] : []),
    ];
    drawDisc(ctx as unknown as Ctx, DISC, dpr, centreFor(focus, dirs.sun, dirs.earth), dirs.sun, markers, palette.current);

    const inset = insetEl.current;
    if (inset && showInset) {
      const ictx = inset.getContext('2d');
      if (ictx) {
        if (inset.width !== INSET * dpr) {
          inset.width = INSET * dpr;
          inset.height = INSET * dpr;
        }
        const polarMarkers: Marker[] = [
          ...sites.filter((s) => s.latDeg <= -80 && s.id !== selected?.id).map((s): Marker => ({ at: s, kind: 'site' })),
          ...(selected ? [{ at: selected, kind: 'selected' as const }] : []),
        ];
        drawPolar(ictx as unknown as Ctx, INSET, dpr, dirs.sun, polarMarkers, palette.current);
      }
    }
  }, [dirs, focus, sites, selected, showInset]);

  if (!ephemerisReady || !dirs) return <div className="ws-skeleton" style={{ height: DISC }} role="status" aria-label="Loading the 2D view" />;

  const summary = summaryLine(focus, dirs.sun, dirs.earth);
  const fmt = (p: LatLon) => `${formatLat(p.latDeg)}, ${formatLonEast(p.lonDegEast)}`;

  return (
    <div className="ws-stack c2">
      <div className="ws-row">
        <SourceTag source="derived" />
        <div className="cmp-seg c2-seg" role="radiogroup" aria-label="What the view is centred on">
          {(['moon', 'sun', 'earth'] as const).map((f) => (
            <button key={f} type="button" role="radio" aria-checked={focus === f} className="cmp-seg__btn" onClick={() => smoothly(() => setFocus(f))}>
              {f === 'moon' ? 'Moon' : f === 'sun' ? 'Sun' : 'Earth'}
            </button>
          ))}
        </div>
      </div>

      <div className="c2-stage" role="img" aria-label={summary}>
        <canvas ref={discEl} className="c2-disc" style={{ width: DISC, height: DISC }} />
        {showInset && (
          <figure className="c2-inset">
            <canvas ref={insetEl} style={{ width: INSET, height: INSET }} />
            <figcaption>South pole, to 80&deg; S</figcaption>
          </figure>
        )}
      </div>

      <ul className="c2-legend">
        <li>
          <span className="c2-key c2-key--lit" /> Lit by the Sun
        </li>
        <li>
          <span className="c2-key c2-key--dark" /> Dark side
        </li>
        <li>
          <span className="c2-key c2-key--sun" /> Sun overhead
        </li>
        <li>
          <span className="c2-key c2-key--earth" /> Earth overhead
        </li>
        <li>
          <span className="c2-key c2-key--site" /> Site
        </li>
      </ul>

      <p className="ws-note" role="note">
        {SMOOTH_SPHERE_LABEL} The shading shows where the Sun is above the horizon of a smooth sphere, not above terrain.
      </p>
      <p className="ws-summary">{summary}</p>
      <DataTable
        caption={`Points in the 2D view, ${formatUtc(tMs)}`}
        columns={['Point', 'Position']}
        rows={[
          ['Sun overhead', fmt(dirs.sun)],
          ['Earth overhead', fmt(dirs.earth)],
          ...(selected
            ? [
                [shortName(selected.name), fmt(selected)],
                [`Sun above the smooth-sphere horizon at ${shortName(selected.name)}`, isLit(selected, dirs.sun) ? 'Yes' : 'No'],
              ]
            : []),
        ]}
      />
      <p className="ws-summary">{FOCUS_LABEL[focus]}. Lunar north is up and east longitude is to the right.</p>
    </div>
  );
}
