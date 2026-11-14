import type { BodyName } from '../../core/types';
import type { ClearanceSeries } from '../../mock';

/**
 * Clearance chart (T3.4, Part 7 item 4). Pure drawing: a line chart of
 * clearance in degrees for Sun and Earth, with a zero line and a shaded
 * margin band. Two canvas layers: the chart layer is redrawn only when the
 * data or the size changes; the cursor layer is redrawn every clock frame.
 *
 * "clearance = elevation + angularRadius − horizonHeight(azimuth)"
 * (CONTRACTS §1). Positive = body clears the horizon; negative = blocked.
 * The ±margin band is the marginal zone.
 *
 * "Done when: zero crossings line up exactly with the interval boundaries
 * in the timeline." (PHASES T3.4).
 */

// ── layout constants ──────────────────────────────────────────────────────────

/** Total chart height in CSS pixels. Keep small enough for a 360 px phone. */
export const CHART_H = 80;

/** Vertical padding inside the chart (top and bottom), in CSS px. */
const PAD_Y = 6;

/** Y range: clearance values outside this range are clamped to the edge. */
export const DEG_RANGE = 10; // ±10° displayed

// ── types ─────────────────────────────────────────────────────────────────────

export interface Palette {
  sun: string;
  earth: string;
  zero: string;      // zero-line and cursor colour (--text-primary)
  margin: string;    // margin band fill (low-alpha grey)
  grid: string;      // grid line colour
  bg: string;        // chart background
}

/**
 * Input for one render frame. Both series must cover the same window
 * [startMs, endMs]. marginDeg is the ±margin from CONTRACTS §1.
 */
export interface ClearanceData {
  startMs: number;
  endMs: number;
  marginDeg: number;
  sun: ClearanceSeries;
  earth: ClearanceSeries;
}

/** The part of the Canvas 2D API this module uses, so tests can pass a recorder. */
export type Ctx = Pick<
  CanvasRenderingContext2D,
  | 'clearRect'
  | 'fillRect'
  | 'beginPath'
  | 'moveTo'
  | 'lineTo'
  | 'closePath'
  | 'fill'
  | 'stroke'
  | 'save'
  | 'restore'
  | 'setTransform'
> & {
  fillStyle: unknown;
  strokeStyle: unknown;
  lineWidth: number;
  globalAlpha: number;
};

// ── coordinate helpers ────────────────────────────────────────────────────────

/** Time → x pixel (CSS). Same formula as Timeline so zero crossings align. */
export function xOf(tMs: number, d: Pick<ClearanceData, 'startMs' | 'endMs'>, width: number): number {
  if (d.endMs <= d.startMs) return 0;
  return ((tMs - d.startMs) / (d.endMs - d.startMs)) * width;
}

/**
 * Clearance degrees → y pixel (CSS), top of canvas = positive (clear).
 * y = 0 when clearanceDeg = +DEG_RANGE, y = CHART_H when = −DEG_RANGE.
 */
export function yOf(clearanceDeg: number): number {
  const clamped = Math.min(DEG_RANGE, Math.max(-DEG_RANGE, clearanceDeg));
  return PAD_Y + ((DEG_RANGE - clamped) / (2 * DEG_RANGE)) * (CHART_H - 2 * PAD_Y);
}

// ── drawing ───────────────────────────────────────────────────────────────────

/**
 * Draw one line series. Skips samples that fall outside the window.
 * Uses moveTo on the first visible sample so the line is not connected to
 * off-screen garbage.
 */
function drawSeries(
  ctx: Ctx,
  series: ClearanceSeries,
  d: ClearanceData,
  width: number,
  colour: string,
): void {
  ctx.beginPath();
  ctx.strokeStyle = colour;
  ctx.lineWidth = 1.5;
  let started = false;
  for (let i = 0; i < series.tMs.length; i++) {
    const t = series.tMs[i];
    if (t < d.startMs || t > d.endMs) continue;
    const x = xOf(t, d, width);
    const y = yOf(series.clearanceDeg[i]);
    if (!started) {
      ctx.moveTo(x, y);
      started = true;
    } else {
      ctx.lineTo(x, y);
    }
  }
  ctx.stroke();
}

/** Draw the full chart layer: background, margin band, zero line, series. */
export function drawChart(ctx: Ctx, d: ClearanceData, width: number, dpr: number, pal: Palette): void {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, CHART_H);

  // Background
  ctx.globalAlpha = 1;
  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, width, CHART_H);

  // Margin band: shaded ±marginDeg zone around zero
  const yMarginTop = yOf(d.marginDeg);
  const yMarginBot = yOf(-d.marginDeg);
  ctx.globalAlpha = 0.18;
  ctx.fillStyle = pal.margin;
  ctx.fillRect(0, yMarginTop, width, yMarginBot - yMarginTop);
  ctx.globalAlpha = 1;

  // Grid: dashed lines at ±5°
  ctx.strokeStyle = pal.grid;
  ctx.lineWidth = 0.5;
  ctx.globalAlpha = 0.35;
  for (const deg of [5, -5]) {
    const y = yOf(deg);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Zero line
  const yZero = yOf(0);
  ctx.strokeStyle = pal.zero;
  ctx.lineWidth = 1;
  ctx.globalAlpha = 0.55;
  ctx.beginPath();
  ctx.moveTo(0, yZero);
  ctx.lineTo(width, yZero);
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Earth line (drawn first so Sun is on top where they overlap)
  drawSeries(ctx, d.earth, d, width, pal.earth);

  // Sun line
  drawSeries(ctx, d.sun, d, width, pal.sun);
}

/** Draw the cursor layer: a single vertical bar at the current time. */
export function drawCursor(ctx: Ctx, x: number, width: number, dpr: number, pal: Palette): void {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, CHART_H);
  ctx.globalAlpha = 1;
  ctx.fillStyle = pal.zero;
  ctx.fillRect(Math.round(x) - 1, 0, 2, CHART_H);
}

// ── two-layer renderer ────────────────────────────────────────────────────────

/**
 * Owns the two layers and counts redraws for tests.
 * `setTime` only touches the cursor layer; the chart layer is redrawn
 * only by `setData` and `resize`.
 */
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
    private readonly pal: Palette,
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
    if (this.data) {
      drawChart(this.chart, this.data, this.width, this.dpr, this.pal);
    } else {
      this.chart.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      this.chart.clearRect(0, 0, this.width, CHART_H);
    }
  }

  private redrawCursor(): void {
    if (!this.width || !this.data) return;
    this.cursorDraws++;
    drawCursor(this.cursor, xOf(this.tMs, this.data, this.width), this.width, this.dpr, this.pal);
  }
}

// ── text alternative ──────────────────────────────────────────────────────────

/** One-line screen-reader summary. Fixed vocabulary (CLAUDE.md rule 4). */
export function summaryLine(d: ClearanceData): string {
  const n = d.sun.clearanceDeg.length;
  if (n === 0) return 'No clearance data.';
  let sunMin = Infinity;
  let sunMax = -Infinity;
  let earthMin = Infinity;
  let earthMax = -Infinity;
  for (let i = 0; i < n; i++) {
    sunMin = Math.min(sunMin, d.sun.clearanceDeg[i]);
    sunMax = Math.max(sunMax, d.sun.clearanceDeg[i]);
  }
  for (let i = 0; i < d.earth.clearanceDeg.length; i++) {
    earthMin = Math.min(earthMin, d.earth.clearanceDeg[i]);
    earthMax = Math.max(earthMax, d.earth.clearanceDeg[i]);
  }
  const fmt = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}°`;
  return (
    `Clearance chart: Sun ${fmt(sunMin)} to ${fmt(sunMax)}, ` +
    `Earth ${fmt(earthMin)} to ${fmt(earthMax)}. ` +
    `Margin band ±${d.marginDeg.toFixed(2)}°. ` +
    `Zero line = body on the horizon.`
  );
}
