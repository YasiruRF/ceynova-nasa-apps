/**
 * Clearance chart (T3.4, Part 7 item 4). Pure layout and drawing: elevation minus the horizon at that
 * azimuth, for the Sun and Earth, with a zero line and a shaded margin band. The chart layer is drawn
 * once per data or size change; the cursor layer is the only thing redrawn while the clock moves.
 * Nothing here computes visibility: the series and the margin come in as data.
 */

export interface ClearanceSeriesData {
  tMs: ArrayLike<number>;
  clearanceDeg: ArrayLike<number>;
}

export interface ClearanceData {
  startMs: number;
  endMs: number;
  /** Half-width of the marginal band, degrees (core/config MARGIN_DEG for the site tier). */
  marginDeg: number;
  sun: ClearanceSeriesData;
  earth: ClearanceSeriesData;
}

export interface ClearancePalette {
  sun: string;
  earth: string;
  grid: string;
  text: string;
  band: string;
  cursor: string;
}

export const CHART_H = 150;
export const GUTTER = 38;
const PAD_TOP = 8;
const PAD_BOTTOM = 8;

export interface Layout {
  width: number;
  plotX: number;
  plotW: number;
  plotY: number;
  plotH: number;
}

export function layoutFor(width: number): Layout {
  return { width, plotX: GUTTER, plotW: Math.max(1, width - GUTTER - 6), plotY: PAD_TOP, plotH: CHART_H - PAD_TOP - PAD_BOTTOM };
}

/** Vertical range in degrees: always contains zero and the whole margin band, with headroom. */
export function yRange(d: ClearanceData): { min: number; max: number } {
  let min = -d.marginDeg;
  let max = d.marginDeg;
  for (const s of [d.sun, d.earth]) {
    for (let i = 0; i < s.clearanceDeg.length; i++) {
      const v = s.clearanceDeg[i];
      if (!Number.isFinite(v)) continue;
      if (v < min) min = v;
      if (v > max) max = v;
    }
  }
  const pad = Math.max((max - min) * 0.06, 0.05);
  return { min: min - pad, max: max + pad };
}

export const xOf = (tMs: number, d: Pick<ClearanceData, 'startMs' | 'endMs'>, l: Layout): number =>
  l.plotX + ((tMs - d.startMs) / (d.endMs - d.startMs)) * l.plotW;

export const yOf = (deg: number, r: { min: number; max: number }, l: Layout): number =>
  l.plotY + (1 - (deg - r.min) / (r.max - r.min)) * l.plotH;

/**
 * Times at which a series crosses `level` (degrees), found by linear interpolation between neighbouring
 * samples. The timeline's interval boundaries are crossings of +margin and -margin, so these are the
 * times the two views must agree on.
 */
export function crossings(s: ClearanceSeriesData, level: number): number[] {
  const out: number[] = [];
  for (let i = 1; i < s.clearanceDeg.length; i++) {
    const a = s.clearanceDeg[i - 1] - level;
    const b = s.clearanceDeg[i] - level;
    if ((a < 0 && b >= 0) || (a >= 0 && b < 0)) {
      const f = a / (a - b);
      out.push(s.tMs[i - 1] + f * (s.tMs[i] - s.tMs[i - 1]));
    }
  }
  return out;
}

/** The part of the 2D canvas API this module uses, so tests can pass a recorder. */
export type Ctx = Pick<
  CanvasRenderingContext2D,
  | 'clearRect' | 'fillRect' | 'beginPath' | 'moveTo' | 'lineTo' | 'stroke' | 'setLineDash' | 'fillText'
  | 'save' | 'restore' | 'rect' | 'clip' | 'setTransform'
> & { fillStyle: unknown; strokeStyle: unknown; lineWidth: number; font: string; textAlign: unknown; textBaseline: unknown };

function tickStep(span: number): number {
  const raw = span / 4;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / mag;
  return (n >= 5 ? 5 : n >= 2 ? 2 : 1) * mag;
}

const fmtTick = (v: number, step: number) => `${v > 0 ? '+' : ''}${v.toFixed(step < 1 ? 1 : 0)}°`;

export function drawChart(ctx: Ctx, d: ClearanceData, width: number, dpr: number, pal: ClearancePalette): void {
  const l = layoutFor(width);
  const r = yRange(d);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, CHART_H);

  // Margin band: between -margin and +margin is "marginal".
  ctx.fillStyle = pal.band;
  const top = yOf(d.marginDeg, r, l);
  const bottom = yOf(-d.marginDeg, r, l);
  ctx.fillRect(l.plotX, top, l.plotW, Math.max(1, bottom - top));

  // Gridlines and labels.
  ctx.font = '10px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  const step = tickStep(r.max - r.min);
  ctx.lineWidth = 1;
  ctx.strokeStyle = pal.grid;
  ctx.fillStyle = pal.text;
  for (let v = Math.ceil(r.min / step) * step; v <= r.max; v += step) {
    if (Math.abs(v) < step / 1000) continue; // zero has its own line
    const y = Math.round(yOf(v, r, l)) + 0.5;
    ctx.beginPath();
    ctx.moveTo(l.plotX, y);
    ctx.lineTo(l.plotX + l.plotW, y);
    ctx.stroke();
    ctx.fillText(fmtTick(v, step), GUTTER - 5, y);
  }

  // Zero line: solid and brighter than the grid.
  ctx.strokeStyle = pal.text;
  ctx.lineWidth = 1;
  const y0 = Math.round(yOf(0, r, l)) + 0.5;
  ctx.beginPath();
  ctx.moveTo(l.plotX, y0);
  ctx.lineTo(l.plotX + l.plotW, y0);
  ctx.stroke();
  ctx.fillStyle = pal.text;
  ctx.fillText('0°', GUTTER - 5, y0);

  // Band edges, dashed.
  ctx.strokeStyle = pal.grid;
  ctx.setLineDash([3, 3]);
  for (const edge of [top, bottom]) {
    const y = Math.round(edge) + 0.5;
    ctx.beginPath();
    ctx.moveTo(l.plotX, y);
    ctx.lineTo(l.plotX + l.plotW, y);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // Series. Earth is dashed so the two lines differ without colour.
  ctx.save();
  ctx.beginPath();
  ctx.rect(l.plotX, l.plotY - 2, l.plotW, l.plotH + 4);
  ctx.clip();
  const line = (s: ClearanceSeriesData, color: string, dash: number[]) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.75;
    ctx.setLineDash(dash);
    ctx.beginPath();
    let penDown = false;
    for (let i = 0; i < s.tMs.length; i++) {
      const x = xOf(s.tMs[i], d, l);
      const y = yOf(s.clearanceDeg[i], r, l);
      if (!Number.isFinite(x) || !Number.isFinite(y)) { penDown = false; continue; }
      if (penDown) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
      penDown = true;
    }
    ctx.stroke();
  };
  line(d.earth, pal.earth, [6, 3]);
  line(d.sun, pal.sun, []);
  ctx.setLineDash([]);
  ctx.restore();
}

export function drawCursor(ctx: Ctx, tMs: number, d: ClearanceData, width: number, dpr: number, pal: ClearancePalette): void {
  const l = layoutFor(width);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, CHART_H);
  const x = Math.round(xOf(tMs, d, l));
  if (x < l.plotX || x > l.plotX + l.plotW) return;
  ctx.fillStyle = pal.cursor;
  ctx.fillRect(x - 1, l.plotY, 2, l.plotH);
}

/** Owns the two layers and counts redraws. `setTime` touches only the cursor layer. */
export class ClearanceRenderer {
  chartDraws = 0;
  cursorDraws = 0;
  private data: ClearanceData | null = null;
  private width = 0;
  private dpr = 1;
  private tMs = 0;

  constructor(
    private readonly chart: Ctx,
    private readonly cursor: Ctx,
    private readonly pal: ClearancePalette,
  ) {}

  setData(d: ClearanceData | null): void {
    this.data = d;
    this.redrawChart();
    this.redrawCursor();
  }

  resize(width: number, dpr: number): void {
    if (width === this.width && dpr === this.dpr) return;
    this.width = width;
    this.dpr = dpr;
    this.redrawChart();
    this.redrawCursor();
  }

  setTime(tMs: number): void {
    this.tMs = tMs;
    this.redrawCursor();
  }

  private redrawChart(): void {
    if (!this.width) return;
    this.chartDraws++;
    if (this.data) drawChart(this.chart, this.data, this.width, this.dpr, this.pal);
    else {
      this.chart.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      this.chart.clearRect(0, 0, this.width, CHART_H);
    }
  }

  private redrawCursor(): void {
    if (!this.width || !this.data) return;
    this.cursorDraws++;
    drawCursor(this.cursor, this.tMs, this.data, this.width, this.dpr, this.pal);
  }
}

const DAY_MS = 86_400_000;

function at(s: ClearanceSeriesData, tMs: number): number {
  // Linear interpolation; samples are evenly spaced and sorted.
  const n = s.tMs.length;
  if (tMs <= s.tMs[0]) return s.clearanceDeg[0];
  if (tMs >= s.tMs[n - 1]) return s.clearanceDeg[n - 1];
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (s.tMs[m] <= tMs) lo = m;
    else hi = m;
  }
  if (tMs === s.tMs[lo]) return s.clearanceDeg[lo];
  if (tMs === s.tMs[hi]) return s.clearanceDeg[hi];
  const f = (tMs - s.tMs[lo]) / (s.tMs[hi] - s.tMs[lo]);
  return s.clearanceDeg[lo] + f * (s.clearanceDeg[hi] - s.clearanceDeg[lo]);
}

export const clearanceAt = at;

/** One-line text alternative (web/CLAUDE.md rule 6). */
export function summaryLine(d: ClearanceData): string {
  const range = (s: ClearanceSeriesData) => {
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i < s.clearanceDeg.length; i++) {
      if (!Number.isFinite(s.clearanceDeg[i])) continue;
      lo = Math.min(lo, s.clearanceDeg[i]);
      hi = Math.max(hi, s.clearanceDeg[i]);
    }
    if (!Number.isFinite(lo)) return 'data unavailable';
    const missing = Array.from(s.clearanceDeg).some((v) => !Number.isFinite(v));
    return `${missing ? 'known samples only (gaps unavailable): ' : ''}${lo.toFixed(1)}° to ${hi.toFixed(1)}°`;
  };
  return (
    `Clearance above the terrain horizon over the window: Sun ${range(d.sun)}, line of sight to Earth ${range(d.earth)}. ` +
    `The marginal band is within ${d.marginDeg}° of zero.`
  );
}

export interface ClearanceTableRow {
  tMs: number;
  sunDeg: number;
  earthDeg: number;
}

/** One row per simulated day at 00:00 of the window start, for the table view. */
export function tableRows(d: ClearanceData): ClearanceTableRow[] {
  const rows: ClearanceTableRow[] = [];
  for (let t = d.startMs; t <= d.endMs; t += DAY_MS) {
    rows.push({ tMs: t, sunDeg: at(d.sun, t), earthDeg: at(d.earth, t) });
  }
  return rows;
}
