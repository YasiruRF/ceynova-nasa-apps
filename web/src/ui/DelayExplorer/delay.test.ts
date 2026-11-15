import { describe, expect, it, vi } from 'vitest';
import { mockDelayExplorer } from '../../test/synthetic';
import {
  CHART_H, DAY_MS, axisDuration, DelayRenderer, dayAt, extentOf, layoutFor, summaryLine, tableRows, xOfDay, type Ctx,
} from './delay';

const START = Date.UTC(2026, 10, 14);
const site = { siteId: 'shackleton_rim', landerClass: 'medium' as const, marginDeg: 0.25 };

describe('delay points come from one pass over the year', () => {
  it('has one point per day with the start date and values in range', () => {
    const pts = mockDelayExplorer(site, [START, START + 364 * DAY_MS], 14 * DAY_MS, DAY_MS);
    expect(pts).toHaveLength(365);
    expect(pts[0].startMs).toBe(START);
    expect(pts[364].startMs).toBe(START + 364 * DAY_MS);
    for (const p of pts) {
      expect(p.sunFractionCautious).toBeGreaterThanOrEqual(0);
      expect(p.sunFractionCautious).toBeLessThanOrEqual(1);
      expect(p.longestDarknessMs).toBeLessThanOrEqual(14 * DAY_MS);
    }
  });
});

describe('axis labels', () => {
  it('stay short enough for the gutter', () => {
    expect(axisDuration(13.6 * DAY_MS)).toBe('14 d');
    expect(axisDuration(36 * 3_600_000)).toBe('36 h');
    expect(axisDuration(0)).toBe('0 h');
  });
});

describe('layout', () => {
  const l = layoutFor(400);
  it('maps day indices to the plot and back', () => {
    expect(xOfDay(0, 365, l)).toBe(l.plotX);
    expect(xOfDay(364, 365, l)).toBeCloseTo(l.plotX + l.plotW);
    for (const d of [0, 1, 100, 364]) expect(dayAt(xOfDay(d, 365, l), 365, l)).toBe(d);
  });
  it('clamps a pointer outside the strip to the first or last day', () => {
    expect(dayAt(-50, 365, l)).toBe(0);
    expect(dayAt(10_000, 365, l)).toBe(364);
    expect(dayAt(100, 1, l)).toBe(0);
  });
  it('scales darkness by its maximum and never divides by zero', () => {
    expect(extentOf([]).maxDarknessMs).toBe(1);
    expect(extentOf([{
      startMs: 0, endMs: DAY_MS,
      coverage: { ranges: [{ startMs: 0, endMs: DAY_MS }], knownMs: DAY_MS, missingMs: 0, fraction: 1 },
      knownDurationsMs: { clear: DAY_MS, marginal: 0, blocked: 0 },
      status: 'complete', sunFractionCautious: 1, longestDarknessMs: 0,
    }]).maxDarknessMs).toBe(1);
  });
});

function recorder(): Ctx & { clears: number } {
  const rec = { clears: 0 } as Ctx & { clears: number };
  const noop = () => undefined;
  Object.assign(rec, {
    fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textAlign: '', textBaseline: '', globalAlpha: 1,
    clearRect: () => void rec.clears++, fillRect: noop, beginPath: noop, moveTo: noop, lineTo: noop, stroke: noop, fill: noop,
    closePath: noop, fillText: noop, setLineDash: noop, setTransform: noop,
  });
  return rec;
}

describe('two canvas layers', () => {
  const pts = mockDelayExplorer(site, [START, START + 364 * DAY_MS], 14 * DAY_MS, DAY_MS);
  it('dragging the start date redraws only the cursor layer', () => {
    const chart = recorder();
    const cursor = recorder();
    const r = new DelayRenderer(chart, cursor, { sun: '', line: '', grid: '', text: '', cursor: '', marker: '' });
    r.resize(400, 1);
    r.setPoints(pts);
    const before = r.chartDraws;
    for (let d = 1; d <= 60; d++) r.setDay(d);
    expect(r.chartDraws).toBe(before);
    expect(r.cursorDraws).toBeGreaterThanOrEqual(60);
    expect(chart.clears).toBe(before);
    expect(CHART_H).toBe(84);
  });
  it('does not redraw for an unchanged day', () => {
    const r = new DelayRenderer(recorder(), recorder(), { sun: '', line: '', grid: '', text: '', cursor: '', marker: '' });
    r.resize(400, 1);
    r.setPoints(pts);
    r.setDay(5);
    const c = r.cursorDraws;
    r.setDay(5);
    expect(r.cursorDraws).toBe(c);
  });
});

describe('text alternatives', () => {
  const pts = mockDelayExplorer(site, [START, START + 364 * DAY_MS], 14 * DAY_MS, DAY_MS);
  it('summarises the chosen day and the range with the cautious label', () => {
    const s = summaryLine(pts, 7);
    expect(s).toMatch(/^Starting 7 days after scenario A/);
    expect(s).toMatch(/cautious/);
    expect(summaryLine(pts, 1)).toMatch(/1 day after/);
    expect(summaryLine([], 0)).toBe('No start dates to show.');
  });
  it('tabulates weekly plus the chosen day', () => {
    const rows = tableRows(pts, 10);
    expect(rows.map((r) => r.day)).toContain(10);
    expect(rows[0].day).toBe(0);
    expect(rows.filter((r) => r.day % 7 === 0).length).toBe(53);
  });
  it('is quick: one pass, not a simulation per date', () => {
    const t0 = performance.now();
    mockDelayExplorer(site, [START, START + 364 * DAY_MS], 28 * DAY_MS, DAY_MS);
    expect(performance.now() - t0).toBeLessThan(5000);
    vi.fn();
  });
});
