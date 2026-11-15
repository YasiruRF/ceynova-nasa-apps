import { describe, expect, it } from 'vitest';
import { FORBIDDEN_WORDS } from '../MethodPanel/methodContent';
import { indexAt, layoutFor, rangeFor, segments, summaryLine, tableRows, xOf, yOf, type SkyPathData } from './plot';

const H = 3_600_000;
const n = 49; // two days, hourly
const tMs = Float64Array.from({ length: n }, (_, i) => i * H);
const data: SkyPathData = {
  horizon: { azStepDeg: 0.5, n: 720, elevationDeg: new Float32Array(720).fill(1), valid: new Uint8Array(720).fill(1), resolutionM: 20 },
  // The Sun sweeps through north (wraps 350 -> 10); Earth wobbles inside a 2 x 1 degree box.
  sun: { tMs, azDeg: Float32Array.from(tMs, (_, i) => (340 + i) % 360), elDeg: Float32Array.from(tMs, (_, i) => 1 + Math.sin(i / 8)) },
  earth: { tMs, azDeg: Float32Array.from(tMs, (_, i) => 150 + Math.sin(i / 6)), elDeg: Float32Array.from(tMs, (_, i) => 3 + 0.5 * Math.cos(i / 6)) },
};

describe('sky path plot (T4.5)', () => {
  it('covers the whole compass by default and contains every track and the horizon', () => {
    const r = rangeFor(data, 'all');
    expect([r.azMin, r.azMax]).toEqual([0, 360]);
    expect(r.elMin).toBeLessThan(0);
    expect(r.elMax).toBeGreaterThan(3.5);
  });
  it('Earth close-up frames the libration loop so the wobble is visible', () => {
    const r = rangeFor(data, 'earth');
    expect(r.azMax - r.azMin).toBeLessThan(6);
    expect(r.azMin).toBeLessThan(149);
    expect(r.azMax).toBeGreaterThan(151);
    const l = layoutFor(360);
    // 2 degrees of azimuth span well over a third of a 360 px plot
    expect(xOf(151, r, l) - xOf(149, r, l)).toBeGreaterThan(l.plotW / 3);
    expect(yOf(r.elMax, r, l)).toBe(l.plotY);
  });
  it('splits a track at the north wrap and at missing samples', () => {
    expect(segments(data.sun.azDeg)).toEqual([[0, 19], [20, 48]]);
    expect(segments([10, 11, NaN, 12, 13])).toEqual([[0, 1], [3, 4]]);
    expect(segments([])).toEqual([]);
  });
  it('finds the sample for a clock time and nothing outside the track', () => {
    expect(indexAt(data.sun, 5.5 * H)).toBe(5);
    expect(indexAt(data.sun, -1)).toBe(-1);
    expect(indexAt(data.sun, 49 * H)).toBe(-1);
  });
  it('has a one-line summary and a daily table, in the fixed vocabulary', () => {
    const text = summaryLine(data);
    expect(text).toContain('libration');
    expect(text).toContain('20 m');
    for (const w of FORBIDDEN_WORDS) expect(text.toLowerCase()).not.toContain(w);
    expect(tableRows(data, (t) => `t${t / H}`).map((r) => r[0])).toEqual(['t0', 't24', 't48']);
  });
});
