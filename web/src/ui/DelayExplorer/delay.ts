import { formatDuration, formatPercent } from '../../core/format';
import type { DelayPoint } from '../../core/types';

/**
 * Delay explorer strip (T3.8, Part 8). Pure layout and drawing. The points come from one pass over the
 * year's intervals (an overlap query per start date), never from a separate simulation per date. Two
 * rows: the cautious Sun above terrain horizon share, and the longest darkness. The chart layer is drawn
 * once per data or size change; the cursor layer follows the chosen start date.
 */

export const DAY_MS = 86_400_000;

export interface DelayPalette {
  sun: string;
  line: string;
  grid: string;
  text: string;
  cursor: string;
  marker: string;
}

/** Short duration for an axis label: "36 h" or "13 d". */
export const axisDuration = (ms: number): string => (ms >= 48 * 3_600_000 ? `${Math.round(ms / DAY_MS)} d` : `${Math.round(ms / 3_600_000)} h`);

export const ROW_H = 38;
export const ROW_GAP = 8;
export const CHART_H = ROW_H * 2 + ROW_GAP;
export const GUTTER = 44;
const RIGHT_PAD = 6;

export interface Layout {
  width: number;
  plotX: number;
  plotW: number;
}

export const layoutFor = (width: number): Layout => ({ width, plotX: GUTTER, plotW: Math.max(1, width - GUTTER - RIGHT_PAD) });

/** x of a day index (0 is scenario A's own start). */
export const xOfDay = (day: number, n: number, l: Layout): number => l.plotX + (n <= 1 ? 0 : (day / (n - 1)) * l.plotW);

/** The day index nearest to a pointer x, clamped to the strip. */
export function dayAt(x: number, n: number, l: Layout): number {
  if (n <= 1) return 0;
  const f = (x - l.plotX) / l.plotW;
  return Math.min(n - 1, Math.max(0, Math.round(f * (n - 1))));
}

export interface Extent {
  maxDarknessMs: number;
}

export const extentOf = (points: readonly DelayPoint[]): Extent => ({
  maxDarknessMs: Math.max(1, ...points.map((p) => p.longestDarknessMs ?? 0)),
});

export type Ctx = Pick<
  CanvasRenderingContext2D,
  'clearRect' | 'fillRect' | 'beginPath' | 'moveTo' | 'lineTo' | 'stroke' | 'fill' | 'closePath' | 'fillText' | 'setLineDash' | 'setTransform'
> & { fillStyle: unknown; strokeStyle: unknown; lineWidth: number; font: string; textAlign: unknown; textBaseline: unknown; globalAlpha: number };

export function drawChart(ctx: Ctx, points: readonly DelayPoint[], width: number, dpr: number, pal: DelayPalette): void {
  const l = layoutFor(width);
  const n = points.length;
  const { maxDarknessMs } = extentOf(points);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, CHART_H);
  ctx.font = '10px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';

  const rowTop = (i: number) => i * (ROW_H + ROW_GAP);
  for (let i = 0; i < 2; i++) {
    const y = rowTop(i);
    ctx.globalAlpha = 1;
    ctx.fillStyle = pal.grid;
    ctx.fillRect(l.plotX, y, l.plotW, 1);
    ctx.fillRect(l.plotX, y + ROW_H - 1, l.plotW, 1);
    ctx.fillStyle = pal.text;
    ctx.fillText(i === 0 ? '100%' : axisDuration(maxDarknessMs), GUTTER - 5, y + 6);
    ctx.fillText(i === 0 ? '0%' : '0', GUTTER - 5, y + ROW_H - 6);
  }
  if (n === 0) return;

  // Row 1: cautious Sun above terrain horizon share, filled so it reads as an amount.
  ctx.fillStyle = pal.sun;
  ctx.globalAlpha = 0.9;
  ctx.beginPath();
  ctx.moveTo(xOfDay(0, n, l), ROW_H - 1);
  for (let i = 0; i < n; i++) ctx.lineTo(xOfDay(i, n, l), ROW_H - 1 - (points[i].sunFractionCautious ?? 0) * (ROW_H - 2));
  ctx.lineTo(xOfDay(n - 1, n, l), ROW_H - 1);
  ctx.closePath();
  ctx.fill();

  // Row 2: longest darkness as a dashed line, so the two rows differ by form and not only by colour.
  ctx.globalAlpha = 1;
  ctx.strokeStyle = pal.line;
  ctx.lineWidth = 1.5;
  ctx.setLineDash([5, 3]);
  ctx.beginPath();
  const y2 = rowTop(1);
  for (let i = 0; i < n; i++) {
    const x = xOfDay(i, n, l);
    const y = y2 + ROW_H - 1 - ((points[i].longestDarknessMs ?? 0) / maxDarknessMs) * (ROW_H - 2);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.setLineDash([]);
}

/** The chosen start date as a vertical line through both rows, and A's own start as a small mark. */
export function drawCursor(ctx: Ctx, day: number, n: number, width: number, dpr: number, pal: DelayPalette): void {
  const l = layoutFor(width);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, CHART_H);
  ctx.globalAlpha = 1;
  ctx.fillStyle = pal.marker;
  ctx.fillRect(Math.round(xOfDay(0, n, l)) - 1, 0, 2, 5);
  ctx.fillStyle = pal.cursor;
  ctx.fillRect(Math.round(xOfDay(day, n, l)) - 1, 0, 2, CHART_H);
}

export class DelayRenderer {
  chartDraws = 0;
  cursorDraws = 0;
  private points: readonly DelayPoint[] = [];
  private width = 0;
  private dpr = 1;
  private day = 0;

  constructor(
    private readonly chart: Ctx,
    private readonly cursor: Ctx,
    private readonly pal: DelayPalette,
  ) {}

  setPoints(p: readonly DelayPoint[]): void {
    this.points = p;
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

  /** Moves the chosen start date. Touches only the cursor layer. */
  setDay(day: number): void {
    if (day === this.day) return;
    this.day = day;
    this.redrawCursor();
  }

  private redrawChart(): void {
    if (!this.width) return;
    this.chartDraws++;
    drawChart(this.chart, this.points, this.width, this.dpr, this.pal);
  }

  private redrawCursor(): void {
    if (!this.width) return;
    this.cursorDraws++;
    drawCursor(this.cursor, this.day, this.points.length, this.width, this.dpr, this.pal);
  }
}

/** One line for screen readers and the caption: the chosen day and the range over the whole strip. */
export function summaryLine(points: readonly DelayPoint[], day: number): string {
  if (points.length === 0) return 'No start dates to show.';
  const p = points[Math.min(points.length - 1, Math.max(0, day))];
  const shares = points.flatMap((x) => (x.status === 'complete' ? [x.sunFractionCautious] : []));
  const selected = p.status === 'complete'
    ? `Sun above terrain horizon ${formatPercent(p.sunFractionCautious)}, longest darkness ${formatDuration(p.longestDarknessMs)} (cautious).`
    : 'Incomplete coverage for this start date.';
  const range = shares.length
    ? ` Across the strip the cautious share runs from ${formatPercent(Math.min(...shares))} to ${formatPercent(Math.max(...shares))}.`
    : '';
  return `Starting ${day} ${day === 1 ? 'day' : 'days'} after scenario A: ${selected}${range}`;
}

export interface DelayRow {
  day: number;
  startMs: number;
  share: string;
  darkness: string;
}

/** One row per week for the table view, plus the chosen day if it falls between weeks. */
export function tableRows(points: readonly DelayPoint[], day: number): DelayRow[] {
  const rows: DelayRow[] = [];
  points.forEach((p, i) => {
    if (i % 7 === 0 || i === day) {
      rows.push({
        day: i,
        startMs: p.startMs,
        share: p.status === 'complete' ? formatPercent(p.sunFractionCautious) : '—',
        darkness: p.status === 'complete' ? formatDuration(p.longestDarknessMs) : '—',
      });
    }
  });
  return rows;
}
