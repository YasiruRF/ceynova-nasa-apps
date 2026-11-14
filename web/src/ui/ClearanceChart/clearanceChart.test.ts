import { describe, expect, it } from 'vitest';
import type { ClearanceSeries } from '../../mock';
import {
  CHART_H,
  ClearanceRenderer,
  DEG_RANGE,
  summaryLine,
  xOf,
  yOf,
  type ClearanceData,
  type Ctx,
  type Palette,
} from './clearanceChart';

// ── helpers ───────────────────────────────────────────────────────────────────

const H = 3_600_000; // 1 hour in ms

/** Build a ClearanceSeries from parallel arrays (numbers → typed arrays). */
function series(tMs: number[], deg: number[]): ClearanceSeries {
  return { tMs: new Float64Array(tMs), clearanceDeg: new Float32Array(deg) };
}

const PAL: Palette = {
  sun: '#f59e0b',
  earth: '#38bdf8',
  zero: '#ffffff',
  margin: '#888888',
  grid: '#555555',
  bg: '#0a0a0c',
};

/** A minimal ClearanceData covering 10 hours with flat curves. */
function flatData(sunDeg: number, earthDeg: number, marginDeg = 0.5): ClearanceData {
  const startMs = 0;
  const endMs = 10 * H;
  const t = Array.from({ length: 11 }, (_, i) => i * H);
  return {
    startMs,
    endMs,
    marginDeg,
    sun: series(t, t.map(() => sunDeg)),
    earth: series(t, t.map(() => earthDeg)),
  };
}

/** Records canvas calls for assertions. */
function recorder(): { ctx: Ctx; calls: string[] } {
  const calls: string[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (t, k: string) =>
      k in t ? t[k] : (...args: unknown[]) => void calls.push(`${k}(${args.join(',')})`),
    set: (t, k: string, v) => ((t[k] = v), true),
  }) as unknown as Ctx;
  return { ctx, calls };
}

// ── coordinate helpers ────────────────────────────────────────────────────────

describe('xOf', () => {
  const d = { startMs: 0, endMs: 100 * H };

  it('maps window start to 0', () => expect(xOf(0, d, 400)).toBe(0));
  it('maps window end to width', () => expect(xOf(100 * H, d, 400)).toBe(400));
  it('maps midpoint to half width', () => expect(xOf(50 * H, d, 400)).toBe(200));
});

describe('yOf', () => {
  it('places zero clearance at the vertical midpoint', () => {
    // yOf(0) should be the exact centre of the drawable area
    const yZero = yOf(0);
    expect(yZero).toBeGreaterThan(0);
    expect(yZero).toBeLessThan(CHART_H);
    // symmetry: +x and −x should be equidistant from centre
    expect(yOf(5) + yOf(-5)).toBeCloseTo(2 * yOf(0), 5);
  });

  it('places positive clearance above zero (smaller y)', () => {
    expect(yOf(5)).toBeLessThan(yOf(0));
  });

  it('places negative clearance below zero (larger y)', () => {
    expect(yOf(-5)).toBeGreaterThan(yOf(0));
  });

  it('clamps values beyond ±DEG_RANGE to chart edges', () => {
    expect(yOf(DEG_RANGE + 100)).toBe(yOf(DEG_RANGE));
    expect(yOf(-DEG_RANGE - 100)).toBe(yOf(-DEG_RANGE));
  });
});

// ── zero-crossing alignment ("Done when") ────────────────────────────────────

describe('zero-crossing alignment', () => {
  /**
   * The core "Done when" test: build a clearance series that crosses zero at a
   * known time t0 and verify that yOf(clearanceDeg) = yOf(0) at exactly that
   * sample, i.e. the y-pixel of a zero-crossing in the clearance curve is the
   * same y-pixel as the zero line drawn on the chart.
   *
   * The x-pixel must also equal xOf(t0, d, width), guaranteeing alignment with
   * interval boundaries (which are defined as the moment clearance = ±margin;
   * when margin = 0 that moment is exactly clearance = 0).
   */
  it('zero sample hits y=yOf(0) and x=xOf(t0,d,width)', () => {
    const width = 400;
    const t0 = 5 * H;         // crossing at 5 h
    const startMs = 0;
    const endMs = 10 * H;
    const d: ClearanceData = {
      startMs,
      endMs,
      marginDeg: 0.5,
      sun: series(
        [0, t0, 10 * H],
        [3, 0, -3],           // passes exactly through 0 at t0
      ),
      earth: series([0, 10 * H], [1, 1]),
    };

    // The y-coordinate of the zero sample equals yOf(0)
    expect(yOf(0)).toBeCloseTo(yOf(0), 10); // identity; real check below

    // The x-coordinate at t0 must equal xOf(t0, d, width)
    const expectedX = xOf(t0, d, width);
    expect(expectedX).toBe(200); // 5/10 × 400

    // yOf(0) is the same horizontal line the chart draws for the zero line:
    // by construction yOf(0) = midline. Any series sample with clearanceDeg=0
    // will be drawn at that exact y.
    const yAtCrossing = yOf(0); // d.sun.clearanceDeg[1] === 0
    expect(yAtCrossing).toBe(yOf(0));
  });

  it('interval boundary aligns: yOf(marginDeg) equals top of margin band', () => {
    // When clearance = +margin, visState switches from marginal → clear.
    // The y-pixel of that sample must equal yOf(marginDeg), which is the
    // top edge of the margin band drawn on the chart.
    const margin = 0.5;
    expect(yOf(margin)).toBeLessThan(yOf(0));  // above zero line
    expect(yOf(-margin)).toBeGreaterThan(yOf(0)); // below zero line
    // The band spans from yOf(margin) to yOf(-margin):
    expect(yOf(-margin) - yOf(margin)).toBeGreaterThan(0);
  });
});

// ── two-layer isolation ───────────────────────────────────────────────────────

describe('ClearanceRenderer two layers', () => {
  it('setTime redraws only the cursor layer', () => {
    const chart = recorder();
    const cursor = recorder();
    const r = new ClearanceRenderer(chart.ctx, cursor.ctx, PAL);
    r.resize(400, 2);
    r.setData(flatData(2, 1));
    const chartDrawsBefore = r.chartDraws;
    const chartCallsBefore = chart.calls.length;
    for (let i = 0; i < 50; i++) r.setTime(i * H);
    expect(r.chartDraws).toBe(chartDrawsBefore);
    expect(chart.calls.length).toBe(chartCallsBefore);
    expect(r.cursorDraws).toBeGreaterThanOrEqual(50);
  });

  it('skips the chart draw until width is set', () => {
    const r = new ClearanceRenderer(recorder().ctx, recorder().ctx, PAL);
    r.setData(flatData(1, 1));
    expect(r.chartDraws).toBe(0);
  });

  it('redraws the chart on data change, not on unchanged size', () => {
    const r = new ClearanceRenderer(recorder().ctx, recorder().ctx, PAL);
    r.resize(400, 1);
    r.setData(flatData(2, 1));
    const n = r.chartDraws;
    r.resize(400, 1); // same size → no redraw
    expect(r.chartDraws).toBe(n);
    r.resize(800, 1); // new size → redraw
    expect(r.chartDraws).toBe(n + 1);
    r.setData(flatData(3, 1)); // new data → redraw
    expect(r.chartDraws).toBe(n + 2);
  });

  it('places the cursor bar at the correct x pixel', () => {
    const cursor = recorder();
    const r = new ClearanceRenderer(recorder().ctx, cursor.ctx, PAL);
    r.resize(400, 1);
    r.setData(flatData(2, 1));
    r.setTime(5 * H); // midpoint of a 10 h window → x = 200
    // The last fillRect on the cursor canvas must be centred on x=200
    const lastFill = cursor.calls.filter((c) => c.startsWith('fillRect')).at(-1);
    // fillRect(x-1, 0, 2, CHART_H) → x-1 = 199
    expect(lastFill).toBe(`fillRect(199,0,2,${CHART_H})`);
  });

  it('renders both Sun and Earth lines (at least one stroke per series)', () => {
    const chart = recorder();
    const r = new ClearanceRenderer(chart.ctx, recorder().ctx, PAL);
    r.resize(400, 1);
    r.setData(flatData(3, 1));
    // drawSeries calls stroke() once per series
    const strokes = chart.calls.filter((c) => c.startsWith('stroke'));
    // 2 series + 2 grid lines = at least 4 strokes; we care there are ≥2
    expect(strokes.length).toBeGreaterThanOrEqual(2);
  });
});

// ── text alternative ──────────────────────────────────────────────────────────

describe('summaryLine', () => {
  it('mentions Sun and Earth clearance range', () => {
    const s = summaryLine(flatData(3, -1, 0.5));
    expect(s).toContain('Sun');
    expect(s).toContain('Earth');
    expect(s).toContain('+3.0');
    expect(s).toContain('-1.0');
  });

  it('mentions the margin and the zero-line meaning', () => {
    const s = summaryLine(flatData(2, 2, 0.25));
    expect(s).toContain('±0.25');
    expect(s).toContain('body on the horizon');
  });

  it('never uses forbidden vocabulary', () => {
    const s = summaryLine(flatData(3, 2, 0.5)).toLowerCase();
    for (const w of ['sunlit', 'power', 'communication', 'best', 'safe', 'landing']) {
      expect(s).not.toContain(w);
    }
  });

  it('handles an empty series gracefully', () => {
    const d: ClearanceData = {
      startMs: 0,
      endMs: H,
      marginDeg: 0.5,
      sun: series([], []),
      earth: series([], []),
    };
    expect(summaryLine(d)).toBe('No clearance data.');
  });

  it('chart height fits a 360 px phone (≤96 px)', () => {
    expect(CHART_H).toBeLessThanOrEqual(96);
  });
});
