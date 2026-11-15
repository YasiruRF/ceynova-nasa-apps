import { describe, expect, it } from 'vitest';
import type { Scenario } from '../../core/types';
import { MARGIN_DEG } from '../../core/config';
import { mockClearanceSeries, mockIntervals } from '../../test/synthetic';
import {
  ClearanceRenderer, CHART_H, clearanceAt, crossings, layoutFor, summaryLine, tableRows, xOf, yOf, yRange,
  type ClearanceData, type ClearancePalette, type Ctx,
} from './clearance';

const DAY = 86_400_000;
const START = Date.UTC(2026, 10, 14);
const scenario: Scenario = { siteId: 'shackleton_rim', landerClass: 'medium', startMs: START, durationMs: 30 * DAY };
const margin = MARGIN_DEG.terrain_20m;
const STEP = 60_000; // 1 minute: fine enough that interpolation error is well under a second of boundary

function build(): ClearanceData {
  return {
    startMs: START,
    endMs: START + scenario.durationMs,
    marginDeg: margin,
    sun: mockClearanceSeries('sun', scenario, STEP),
    earth: mockClearanceSeries('earth', scenario, STEP),
  };
}

const pal: ClearancePalette = { sun: '#f90', earth: '#3bf', grid: '#444', text: '#ddd', band: '#222', cursor: '#fff' };

function recorder(): Ctx & { ops: string[] } {
  const ops: string[] = [];
  const f = (name: string) => () => void ops.push(name);
  return {
    ops, fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textAlign: '', textBaseline: '',
    clearRect: f('clear'), fillRect: f('fillRect'), beginPath: f('begin'), moveTo: f('move'), lineTo: f('line'),
    stroke: f('stroke'), setLineDash: f('dash'), fillText: f('text'), save: f('save'), restore: f('restore'),
    rect: f('rect'), clip: f('clip'), setTransform: f('transform'),
  };
}

describe('crossings align with the timeline interval boundaries', () => {
  it.each(['sun', 'earth'] as const)('%s: each interval boundary is a crossing of +margin or -margin', (body) => {
    const d = build();
    const series = d[body];
    const intervals = mockIntervals(body, scenario, margin);
    const found = [...crossings(series, margin), ...crossings(series, -margin)];
    const boundaries = intervals.slice(1).map((iv) => iv.startMs);
    expect(boundaries.length).toBeGreaterThan(0);
    for (const b of boundaries) {
      const nearest = Math.min(...found.map((t) => Math.abs(t - b)));
      expect(nearest).toBeLessThan(5_000); // within 5 seconds
    }
  });
  it('finds no crossing in a series that never reaches the level', () => {
    expect(crossings({ tMs: [0, 1, 2], clearanceDeg: [1, 2, 3] }, 0)).toEqual([]);
  });
  it('interpolates a single crossing exactly', () => {
    expect(crossings({ tMs: [0, 10], clearanceDeg: [-1, 3] }, 0)).toEqual([2.5]);
  });
});

describe('layout', () => {
  it('always contains zero and the whole margin band in the range', () => {
    const r = yRange({ ...build(), sun: { tMs: [0], clearanceDeg: [5] }, earth: { tMs: [0], clearanceDeg: [6] } });
    expect(r.min).toBeLessThan(-margin);
    expect(r.max).toBeGreaterThan(6);
  });
  it('maps the window ends to the plot edges and higher clearance upwards', () => {
    const d = build();
    const l = layoutFor(400);
    expect(xOf(d.startMs, d, l)).toBe(l.plotX);
    expect(xOf(d.endMs, d, l)).toBeCloseTo(l.plotX + l.plotW);
    const r = yRange(d);
    expect(yOf(1, r, l)).toBeLessThan(yOf(0, r, l));
  });
  it('interpolates clearance between samples', () => {
    expect(clearanceAt({ tMs: [0, 10], clearanceDeg: [0, 10] }, 5)).toBe(5);
    expect(clearanceAt({ tMs: [0, 10], clearanceDeg: [0, 10] }, -5)).toBe(0);
  });
});

describe('two canvas layers', () => {
  it('scrubbing redraws only the cursor layer', () => {
    const chart = recorder();
    const cursor = recorder();
    const r = new ClearanceRenderer(chart, cursor, pal);
    r.resize(360, 2);
    r.setData(build());
    const chartDraws = r.chartDraws;
    for (let i = 0; i < 20; i++) r.setTime(START + i * 3_600_000);
    expect(r.chartDraws).toBe(chartDraws);
    expect(r.cursorDraws).toBeGreaterThanOrEqual(20);
    expect(chart.ops.filter((o) => o === 'clear')).toHaveLength(chartDraws);
  });
  it('redraws the chart on a width change and clears when there is no site', () => {
    const r = new ClearanceRenderer(recorder(), recorder(), pal);
    r.resize(360, 1);
    r.setData(null);
    const before = r.chartDraws;
    r.resize(300, 1);
    expect(r.chartDraws).toBe(before + 1);
    expect(CHART_H).toBeGreaterThan(0);
  });
});

describe('text alternatives', () => {
  it('summarises both bodies and the margin using the fixed vocabulary', () => {
    const s = summaryLine(build());
    expect(s).toMatch(/Sun/);
    expect(s).toMatch(/line of sight to Earth/);
    expect(s).toMatch(/0\.25/);
    expect(s.toLowerCase()).not.toMatch(/sunlit|communication|power available/);
  });
  it('lists one table row per day, window ends included', () => {
    const rows = tableRows(build());
    expect(rows).toHaveLength(31);
    expect(rows[0].tMs).toBe(START);
  });
});
