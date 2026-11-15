import type { DataGap, Interval, VisState } from '../../core/types';

/**
 * Timeline strips (T3.3, Part 7 item 3). Pure layout and drawing: rows for Sun,
 * Earth and both; clear is a solid fill, marginal is hatched, blocked is dark.
 * The chart layer is drawn once per data or size change; the cursor layer is the
 * only thing redrawn while the clock moves.
 */

export type RowKey = 'sun' | 'earth' | 'both';
export const ROWS: RowKey[] = ['sun', 'earth', 'both'];

export const ROW_LABEL: Record<RowKey, string> = {
  sun: 'Sun above terrain horizon',
  earth: 'Line of sight to Earth',
  both: 'Both Sun and Earth visible',
};
export const ROW_SHORT: Record<RowKey, string> = { sun: 'Sun', earth: 'Earth', both: 'Both' };

export interface TimelineEvent {
  row: 'sun' | 'earth';
  kind: 'rise' | 'set';
  earliestMs: number;
  latestMs: number;
}

export interface TimelineData {
  startMs: number;
  endMs: number;
  rows: Record<RowKey, Interval[]>;
  events: TimelineEvent[];
  gaps?: Partial<Record<RowKey, DataGap[]>>;
}

/** Combined known time is the intersection: its gaps are the union, never a min-duration shortcut. */
export function scenarioGaps(r: { sunResult: { gaps: DataGap[] }; earthResult: { gaps: DataGap[] } }): Record<RowKey, DataGap[]> {
  const all = [...r.sunResult.gaps, ...r.earthResult.gaps];
  const boundaries = [...new Set(all.flatMap((g) => [g.startMs, g.endMs]))].sort((a, b) => a - b);
  const both: DataGap[] = [];
  for (let i = 1; i < boundaries.length; i++) {
    const startMs = boundaries[i - 1], endMs = boundaries[i];
    const hit = all.filter((g) => g.startMs <= startMs && g.endMs >= endMs);
    if (!hit.length) continue;
    const reason = hit.some((g) => g.reason === 'ephemeris_gap') ? 'ephemeris_gap' : hit[0].reason;
    const previous = both[both.length - 1];
    if (previous?.endMs === startMs && previous.reason === reason) previous.endMs = endMs;
    else both.push({ startMs, endMs, reason });
  }
  return { sun: r.sunResult.gaps, earth: r.earthResult.gaps, both };
}

export interface Palette {
  sun: string;
  earth: string;
  both: string;
  blocked: string;
  cursor: string;
}

export const MARKER_H = 9;
export const ROW_H = 13;
export const ROW_GAP = 5;
export const CHART_H = MARKER_H + ROWS.length * ROW_H + (ROWS.length - 1) * ROW_GAP;

export const rowTop = (i: number): number => MARKER_H + i * (ROW_H + ROW_GAP);

export function xOf(tMs: number, d: Pick<TimelineData, 'startMs' | 'endMs'>, width: number): number {
  return ((tMs - d.startMs) / (d.endMs - d.startMs)) * width;
}

export interface Segment {
  x0: number;
  x1: number;
  state: VisState;
}

/** Intervals as pixel spans, clipped to the window. */
export function segments(intervals: Interval[], d: Pick<TimelineData, 'startMs' | 'endMs'>, width: number): Segment[] {
  const out: Segment[] = [];
  for (const iv of intervals) {
    const x0 = Math.max(0, xOf(iv.startMs, d, width));
    const x1 = Math.min(width, xOf(iv.endMs, d, width));
    if (x1 > x0) out.push({ x0, x1, state: iv.state });
  }
  return out;
}

/** The part of the 2D canvas API this module uses, so tests can pass a recorder. */
export type Ctx = Pick<
  CanvasRenderingContext2D,
  | 'clearRect' | 'fillRect' | 'beginPath' | 'moveTo' | 'lineTo' | 'closePath' | 'fill' | 'stroke' | 'save' | 'restore'
  | 'rect' | 'clip' | 'setTransform'
> & { fillStyle: unknown; strokeStyle: unknown; lineWidth: number; globalAlpha: number };

export function drawChart(ctx: Ctx, d: TimelineData, width: number, dpr: number, pal: Palette): void {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, CHART_H);
  ROWS.forEach((key, i) => {
    const y = rowTop(i);
    ctx.globalAlpha = 1;
    ctx.fillStyle = pal.blocked;
    ctx.fillRect(0, y, width, ROW_H); // blocked is the dark ground of the row
    for (const s of segments(d.rows[key], d, width)) {
      if (s.state === 'blocked') continue;
      const w = Math.max(s.x1 - s.x0, 1); // never let a short interval vanish
      if (s.state === 'clear') {
        ctx.fillStyle = pal[key];
        ctx.fillRect(s.x0, y, w, ROW_H);
      } else {
        // Marginal: diagonal hatch in the row's colour, so it does not depend on colour alone.
        ctx.save();
        ctx.beginPath();
        ctx.rect(s.x0, y, w, ROW_H);
        ctx.clip();
        ctx.strokeStyle = pal[key];
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        for (let x = s.x0 - ROW_H; x < s.x0 + w + ROW_H; x += 5) {
          ctx.moveTo(x, y + ROW_H);
          ctx.lineTo(x + ROW_H, y);
        }
        ctx.stroke();
        ctx.restore();
      }
    }
    // Unknown is neutral with horizontal strokes, distinct from marginal diagonal hatching.
    for (const gap of d.gaps?.[key] ?? []) {
      const x0 = Math.max(0, xOf(gap.startMs, d, width));
      const x1 = Math.min(width, xOf(gap.endMs, d, width));
      if (x1 <= x0) continue;
      ctx.fillStyle = '#73737b';
      ctx.fillRect(x0, y, x1 - x0, ROW_H);
      ctx.strokeStyle = '#e4e4e7'; ctx.lineWidth = 1;
      ctx.beginPath();
      for (let dy = 3; dy < ROW_H; dy += 4) {
        ctx.moveTo(x0, y + dy); ctx.lineTo(x1, y + dy);
      }
      ctx.stroke();
    }
  });
  // Event markers above the rows: a rise points up, a set points down, at the middle of its range.
  for (const e of d.events) {
    const x = xOf((e.earliestMs + e.latestMs) / 2, d, width);
    if (x < 0 || x > width) continue;
    ctx.fillStyle = pal[e.row];
    ctx.beginPath();
    if (e.kind === 'rise') {
      ctx.moveTo(x, 1);
      ctx.lineTo(x + 4, MARKER_H - 2);
      ctx.lineTo(x - 4, MARKER_H - 2);
    } else {
      ctx.moveTo(x, MARKER_H - 2);
      ctx.lineTo(x + 4, 1);
      ctx.lineTo(x - 4, 1);
    }
    ctx.closePath();
    ctx.fill();
  }
}

export function drawCursor(ctx: Ctx, x: number, width: number, dpr: number, pal: Palette): void {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, CHART_H);
  ctx.fillStyle = pal.cursor;
  ctx.fillRect(Math.round(x) - 1, 0, 2, CHART_H);
}

/**
 * Owns the two layers and counts their redraws. `setTime` touches only the cursor
 * layer; the chart layer is redrawn only by `setData` and `resize`.
 */
export class TimelineRenderer {
  chartDraws = 0;
  cursorDraws = 0;
  private data: TimelineData | null = null;
  private width = 0;
  private dpr = 1;
  private tMs = 0;

  constructor(
    private readonly chart: Ctx,
    private readonly cursor: Ctx,
    private readonly pal: Palette,
  ) {}

  setData(d: TimelineData | null): void {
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
    drawCursor(this.cursor, xOf(this.tMs, this.data, this.width), this.width, this.dpr, this.pal);
  }
}

const sumClear = (list: Interval[]): number =>
  list.reduce((a, iv) => (iv.state === 'clear' ? a + iv.endMs - iv.startMs : a), 0);

/** One-line text alternative (web/CLAUDE.md rule 6). Leads with the cautious value. */
export function summaryLine(d: TimelineData): string {
  const windowMs = d.endMs - d.startMs;
  if (ROWS.some((row) => d.gaps?.[row]?.length)) {
    return ROWS.map((row) => {
      const unknown = (d.gaps?.[row] ?? []).reduce((n, g) => n + Math.max(0, Math.min(g.endMs, d.endMs) - Math.max(g.startMs, d.startMs)), 0);
      return `${ROW_SHORT[row]}: ${windowMs - unknown} ms known, ${unknown} ms data unavailable; `
        + (unknown ? 'full-window fraction unavailable' : `${Math.round(sumClear(d.rows[row]) / windowMs * 100)}% clear`);
    }).join('. ') + '.';
  }
  const pct = (k: RowKey) => `${Math.round((sumClear(d.rows[k]) / windowMs) * 100)}%`;
  return (
    `${ROW_LABEL.sun} for ${pct('sun')} of the window, ${ROW_LABEL.earth.toLowerCase().replace('earth', 'Earth')} for ${pct('earth')}, ` +
    `${ROW_LABEL.both.toLowerCase().replace('sun', 'Sun').replace('earth', 'Earth')} for ${pct('both')} (cautious values: clear only).`
  );
}

export interface TableRow {
  row: RowKey;
  state: VisState | 'unknown';
  startMs: number;
  endMs: number;
  note: string;
}

/** The same data as a table (web/CLAUDE.md rule 6). Edge-cut intervals are flagged (Part 6). */
export function tableRows(d: TimelineData): TableRow[] {
  return ROWS.flatMap((row) =>
    [...d.rows[row].map((iv) => ({
      row,
      state: iv.state,
      startMs: iv.startMs,
      endMs: iv.endMs,
      note: [iv.startsBeforeWindow ? 'started before window' : '', iv.endsAfterWindow ? 'continues after window' : '']
        .filter(Boolean)
        .join('; '),
    })), ...(d.gaps?.[row] ?? []).map((g) => ({ row, state: 'unknown' as const,
      startMs: g.startMs, endMs: g.endMs, note: `Data unavailable: ${g.reason.replaceAll('_', ' ')}`,
    }))].sort((a, b) => a.startMs - b.startMs),
  );
}
