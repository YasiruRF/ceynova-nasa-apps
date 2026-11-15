/**
 * Sky path plot (T4.5, Part 7 item 5). Pure layout and drawing for an azimuth-elevation diagram:
 * the horizon profile filled, and the Sun and Earth tracks across the window. Nothing here
 * computes visibility; the tracks and the profile come in as data.
 */
import type { HorizonProfile } from '../../core/types';

export interface SkyTrack {
  tMs: ArrayLike<number>;
  /** Degrees clockwise from north. NaN where no ephemeris is loaded. */
  azDeg: ArrayLike<number>;
  /** Degrees above the local horizontal plane (centre of the disc). */
  elDeg: ArrayLike<number>;
}

export interface SkyPathData {
  horizon: Pick<HorizonProfile, 'azStepDeg' | 'n' | 'elevationDeg' | 'valid' | 'resolutionM'>;
  sun: SkyTrack;
  earth: SkyTrack;
}

export type SkyZoom = 'all' | 'earth';

export interface SkyRange { azMin: number; azMax: number; elMin: number; elMax: number; }

export const CHART_H = 220;
const GUTTER = 34;
const PAD = 8;

export interface Layout { width: number; plotX: number; plotW: number; plotY: number; plotH: number; }
export const layoutFor = (width: number): Layout => ({
  width, plotX: GUTTER, plotW: Math.max(1, width - GUTTER - 6), plotY: PAD, plotH: CHART_H - PAD - 18,
});

function bounds(xs: ArrayLike<number>): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < xs.length; i++) {
    const v = xs[i];
    if (Number.isNaN(v)) continue;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  return [lo, hi];
}

/** Axis ranges. `all` is the whole compass; `earth` frames Earth's small monthly loop so its wobble is visible. */
export function rangeFor(d: SkyPathData, zoom: SkyZoom): SkyRange {
  const [eAzLo, eAzHi] = bounds(d.earth.azDeg);
  const [eElLo, eElHi] = bounds(d.earth.elDeg);
  if (zoom === 'earth' && Number.isFinite(eAzLo) && eAzHi - eAzLo < 180) {
    const padAz = Math.max(1, (eAzHi - eAzLo) * 0.25);
    const padEl = Math.max(1, (eElHi - eElLo) * 0.25);
    return { azMin: eAzLo - padAz, azMax: eAzHi + padAz, elMin: eElLo - padEl, elMax: eElHi + padEl };
  }
  const [sLo, sHi] = bounds(d.sun.elDeg);
  const [hLo, hHi] = bounds(d.horizon.elevationDeg);
  const lo = Math.min(sLo, eElLo, hLo, 0);
  const hi = Math.max(sHi, eElHi, hHi, 0);
  const pad = Math.max(1, (hi - lo) * 0.08);
  return { azMin: 0, azMax: 360, elMin: lo - pad, elMax: hi + pad };
}

export const xOf = (az: number, r: SkyRange, l: Layout) => l.plotX + ((az - r.azMin) / (r.azMax - r.azMin)) * l.plotW;
export const yOf = (el: number, r: SkyRange, l: Layout) => l.plotY + (1 - (el - r.elMin) / (r.elMax - r.elMin)) * l.plotH;

/** Index runs of a track that can be joined with a line: split at missing samples and at the 360 to 0 wrap. */
export function segments(az: ArrayLike<number>): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  let start = -1;
  for (let i = 0; i <= az.length; i++) {
    const ok = i < az.length && !Number.isNaN(az[i]);
    const jump = ok && start >= 0 && Math.abs(az[i] - az[i - 1]) > 180;
    if (start >= 0 && (!ok || jump)) {
      out.push([start, i - 1]);
      start = -1;
    }
    if (ok && start < 0) start = i;
  }
  return out;
}

export interface SkyPalette { sun: string; earth: string; terrain: string; grid: string; text: string; }

export interface Ctx {
  canvas?: unknown;
  fillStyle: unknown; strokeStyle: unknown; lineWidth: number; font: string; globalAlpha: number;
  textAlign: string; textBaseline: string;
  setTransform(a: number, b: number, c: number, d: number, e: number, f: number): void;
  clearRect(x: number, y: number, w: number, h: number): void;
  beginPath(): void; closePath(): void; moveTo(x: number, y: number): void; lineTo(x: number, y: number): void;
  rect(x: number, y: number, w: number, h: number): void; arc(x: number, y: number, r: number, a: number, b: number): void;
  fill(): void; stroke(): void; save(): void; restore(): void; clip(): void;
  fillText(t: string, x: number, y: number): void; setLineDash(d: number[]): void;
}

/** The cached chart layer: grid, filled horizon, both tracks. */
export function drawChart(c: Ctx, d: SkyPathData, r: SkyRange, l: Layout, p: SkyPalette, dpr: number): void {
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, l.width, CHART_H);
  c.font = '10px "JetBrains Mono", monospace';
  c.fillStyle = p.text;
  c.strokeStyle = p.grid;
  c.lineWidth = 1;
  c.textBaseline = 'middle';
  c.textAlign = 'right';
  const elStep = r.elMax - r.elMin > 12 ? 5 : r.elMax - r.elMin > 5 ? 2 : 1;
  for (let el = Math.ceil(r.elMin / elStep) * elStep; el <= r.elMax; el += elStep) {
    const y = yOf(el, r, l);
    c.globalAlpha = el === 0 ? 1 : 0.5;
    c.beginPath(); c.moveTo(l.plotX, y); c.lineTo(l.plotX + l.plotW, y); c.stroke();
    c.globalAlpha = 1;
    c.fillText(`${el}°`, l.plotX - 4, y);
  }
  c.textAlign = 'center';
  c.textBaseline = 'top';
  const azSpan = r.azMax - r.azMin;
  const azStep = azSpan > 180 ? 90 : azSpan > 40 ? 10 : azSpan > 10 ? 5 : 1;
  const names: Record<number, string> = { 0: 'N', 90: 'E', 180: 'S', 270: 'W', 360: 'N' };
  for (let az = Math.ceil(r.azMin / azStep) * azStep; az <= r.azMax; az += azStep) {
    const norm = ((az % 360) + 360) % 360;
    c.fillText(azSpan > 180 ? names[az] ?? `${az}°` : `${norm}°`, xOf(az, r, l), l.plotY + l.plotH + 4);
  }

  c.save();
  c.beginPath(); c.rect(l.plotX, l.plotY, l.plotW, l.plotH); c.clip();

  // Horizon: filled where the profile is valid. Invalid azimuths are left open (unknown, never flat).
  const h = d.horizon;
  const bottom = l.plotY + l.plotH;
  c.fillStyle = p.terrain;
  const first = Math.floor(r.azMin / h.azStepDeg);
  const last = Math.ceil(r.azMax / h.azStepDeg);
  for (let i = first; i < last; i++) {
    const a = ((i % h.n) + h.n) % h.n;
    const b = (a + 1) % h.n;
    if (!h.valid[a] || !h.valid[b]) continue;
    const x0 = xOf(i * h.azStepDeg, r, l);
    const x1 = xOf((i + 1) * h.azStepDeg, r, l);
    c.beginPath();
    c.moveTo(x0, bottom); c.lineTo(x0, yOf(h.elevationDeg[a], r, l)); c.lineTo(x1, yOf(h.elevationDeg[b], r, l)); c.lineTo(x1, bottom);
    c.closePath(); c.fill();
  }

  const track = (t: SkyTrack, colour: string) => {
    c.strokeStyle = colour;
    c.lineWidth = 1.5;
    for (const [a, b] of segments(t.azDeg)) {
      c.beginPath();
      for (let i = a; i <= b; i++) {
        const x = xOf(t.azDeg[i], r, l);
        const y = yOf(t.elDeg[i], r, l);
        if (i === a) c.moveTo(x, y); else c.lineTo(x, y);
      }
      c.stroke();
    }
  };
  track(d.sun, p.sun);
  track(d.earth, p.earth);
  c.restore();
}

/** The cursor layer: where each body is at the clock time. The only thing redrawn while the clock moves. */
export function drawCursor(c: Ctx, d: SkyPathData, r: SkyRange, l: Layout, p: SkyPalette, dpr: number, tMs: number): void {
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, l.width, CHART_H);
  const dot = (t: SkyTrack, colour: string) => {
    const i = indexAt(t, tMs);
    if (i < 0 || Number.isNaN(t.azDeg[i])) return;
    const x = xOf(t.azDeg[i], r, l);
    const y = yOf(t.elDeg[i], r, l);
    if (x < l.plotX || x > l.plotX + l.plotW || y < l.plotY || y > l.plotY + l.plotH) return;
    c.fillStyle = colour;
    c.strokeStyle = p.text;
    c.lineWidth = 1.5;
    c.beginPath(); c.arc(x, y, 5, 0, Math.PI * 2); c.fill(); c.stroke();
  };
  dot(d.sun, p.sun);
  dot(d.earth, p.earth);
}

/** Nearest sample at or before `tMs`, or -1 outside the track. Samples are evenly spaced. */
export function indexAt(t: SkyTrack, tMs: number): number {
  const n = t.tMs.length;
  if (n < 2 || tMs < t.tMs[0] || tMs > t.tMs[n - 1]) return -1;
  return Math.min(n - 1, Math.floor((tMs - t.tMs[0]) / (t.tMs[1] - t.tMs[0])));
}

const span = (xs: ArrayLike<number>) => {
  const [lo, hi] = bounds(xs);
  return Number.isFinite(lo) ? { lo, hi } : null;
};

/** One-line text alternative (web/CLAUDE.md rule 6). */
export function summaryLine(d: SkyPathData): string {
  const s = span(d.sun.elDeg);
  const eEl = span(d.earth.elDeg);
  const eAz = span(d.earth.azDeg);
  if (!s || !eEl || !eAz) return 'No Sun and Earth positions are loaded for this window.';
  const f = (v: number) => `${v.toFixed(1)}°`;
  const horizon = d.horizon.resolutionM === null ? 'a flat geometric horizon' : `the terrain horizon from the ${d.horizon.resolutionM} m elevation data`;
  return `Over this window the Sun's elevation runs from ${f(s.lo)} to ${f(s.hi)}. Earth stays within ${f(eAz.hi - eAz.lo)} of azimuth and ${f(eEl.hi - eEl.lo)} of elevation (its libration loop), drawn against ${horizon}.`;
}

/** One row per day for the table view. */
export function tableRows(d: SkyPathData, formatUtc: (tMs: number) => string): string[][] {
  const rows: string[][] = [];
  const n = d.sun.tMs.length;
  if (n < 2) return rows;
  const step = Math.max(1, Math.round(86_400_000 / (d.sun.tMs[1] - d.sun.tMs[0])));
  const f = (v: number) => (Number.isNaN(v) ? 'no data' : v.toFixed(1));
  for (let i = 0; i < n; i += step) {
    rows.push([formatUtc(d.sun.tMs[i]), f(d.sun.azDeg[i]), f(d.sun.elDeg[i]), f(d.earth.azDeg[i]), f(d.earth.elDeg[i])]);
  }
  return rows;
}
