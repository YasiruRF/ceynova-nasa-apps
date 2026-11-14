import { describe, expect, it } from 'vitest';
import type { Interval } from '../../core/types';
import {
  CHART_H,
  TimelineRenderer,
  segments,
  summaryLine,
  tableRows,
  xOf,
  type Ctx,
  type Palette,
  type TimelineData,
} from './timelineLayout';

const H = 3_600_000;
const iv = (a: number, b: number, state: Interval['state'], cut = false): Interval => ({
  startMs: a * H, endMs: b * H, state, startsBeforeWindow: cut, endsAfterWindow: false,
});
const data: TimelineData = {
  startMs: 0,
  endMs: 100 * H,
  rows: {
    sun: [iv(0, 40, 'clear', true), iv(40, 50, 'marginal'), iv(50, 100, 'blocked')],
    earth: [iv(0, 100, 'clear')],
    both: [iv(0, 40, 'clear'), iv(40, 50, 'marginal'), iv(50, 100, 'blocked')],
  },
  events: [{ row: 'sun', kind: 'set', earliestMs: 40 * H, latestMs: 50 * H }],
};
const pal: Palette = { sun: '#f59e0b', earth: '#38bdf8', both: '#fff', blocked: '#3a3a40', cursor: '#fff' };

/** Records which canvas calls were made. */
function recorder(): { ctx: Ctx; calls: string[] } {
  const calls: string[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (t, k: string) => (k in t ? t[k] : (...args: unknown[]) => void calls.push(`${k}(${args.join(',')})`)),
    set: (t, k: string, v) => ((t[k] = v), true),
  }) as unknown as Ctx;
  return { ctx, calls };
}

describe('timeline layout', () => {
  it('maps time to pixels across the window', () => {
    expect(xOf(0, data, 360)).toBe(0);
    expect(xOf(50 * H, data, 360)).toBe(180);
    expect(xOf(100 * H, data, 360)).toBe(360);
  });

  it('turns intervals into spans that tile the width', () => {
    const s = segments(data.rows.sun, data, 360);
    expect(s.map((x) => x.state)).toEqual(['clear', 'marginal', 'blocked']);
    expect(s[0].x0).toBe(0);
    expect(s[2].x1).toBe(360);
    expect(s[1].x0).toBe(s[0].x1);
  });

  it('clips intervals that run past the window', () => {
    const s = segments([iv(-20, 120, 'clear')], data, 360);
    expect(s).toEqual([{ x0: 0, x1: 360, state: 'clear' }]);
  });

  it('fits three rows in a strip short enough for a 360 px phone', () => {
    expect(CHART_H).toBeLessThanOrEqual(64);
  });
});

describe('two layers', () => {
  it('scrubbing redraws only the cursor layer', () => {
    const chart = recorder();
    const cursor = recorder();
    const r = new TimelineRenderer(chart.ctx, cursor.ctx, pal);
    r.resize(360, 2);
    r.setData(data);
    const chartDraws = r.chartDraws;
    const chartCalls = chart.calls.length;
    for (let i = 0; i < 50; i++) r.setTime(i * 2 * H);
    expect(r.chartDraws).toBe(chartDraws);
    expect(chart.calls.length).toBe(chartCalls);
    expect(r.cursorDraws).toBeGreaterThanOrEqual(50);
  });

  it('redraws the chart when the data or the size changes, not when the size is unchanged', () => {
    const r = new TimelineRenderer(recorder().ctx, recorder().ctx, pal);
    r.resize(360, 1);
    r.setData(data);
    const n = r.chartDraws;
    r.resize(360, 1);
    expect(r.chartDraws).toBe(n);
    r.resize(720, 1);
    expect(r.chartDraws).toBe(n + 1);
    r.setData({ ...data });
    expect(r.chartDraws).toBe(n + 2);
  });

  it('hatches marginal intervals instead of filling them flat', () => {
    const chart = recorder();
    const r = new TimelineRenderer(chart.ctx, recorder().ctx, pal);
    r.resize(360, 1);
    r.setData(data);
    expect(chart.calls.some((c) => c.startsWith('clip'))).toBe(true);
    expect(chart.calls.some((c) => c.startsWith('stroke'))).toBe(true);
  });

  it('draws the cursor at the clock time', () => {
    const cursor = recorder();
    const r = new TimelineRenderer(recorder().ctx, cursor.ctx, pal);
    r.resize(360, 1);
    r.setData(data);
    r.setTime(50 * H);
    expect(cursor.calls[cursor.calls.length - 1]).toBe(`fillRect(179,0,2,${CHART_H})`);
  });
});

describe('text alternative', () => {
  it('summarises with the fixed wording and cautious values', () => {
    const s = summaryLine(data);
    expect(s).toContain('Sun above terrain horizon for 40% of the window');
    expect(s).toContain('line of sight to Earth for 100%');
    expect(s).toContain('both Sun and Earth visible for 40%');
    for (const w of ['sunlit', 'power', 'communication', 'best', 'safe']) expect(s.toLowerCase()).not.toContain(w);
  });

  it('lists every interval and flags one cut by the window edge', () => {
    const rows = tableRows(data);
    expect(rows).toHaveLength(7);
    expect(rows[0].note).toBe('started before window');
    expect(rows[1].note).toBe('');
  });
});
