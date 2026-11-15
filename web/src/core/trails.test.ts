import { describe, expect, it } from 'vitest';
import { MOON_RADIUS_KM, SIDEREAL_MONTH_D, directionTrails, earthOrbitTangent, earthTrack, indexAt, moonOrbitRing, pointAt, sampleWindow, type Sampler, type V3 } from './trails';

const DAY = 86_400_000;
const sample: Sampler = (t) => ({ sunUnit: [Math.cos(t / DAY), Math.sin(t / DAY), 0], sunDistKm: 1.5e8, earthKm: [384_400, 1000 * Math.sin(t / DAY), 0] });
const len = (v: V3) => Math.hypot(...v);

describe('travel lines', () => {
  const series = sampleWindow(0, 10 * DAY, DAY, sample);
  it('samples across the window and skips times with no data', () => {
    expect(series).toHaveLength(11);
    expect(sampleWindow(0, 4 * DAY, DAY, (t) => (t === 2 * DAY ? null : sample(t)))).toHaveLength(4);
  });
  it('puts the Sun and Earth directions on the ring and the Earth track in Moon radii', () => {
    const d = directionTrails(series, 2.2);
    expect(d.sun.points.every((p) => Math.abs(len(p) - 2.2) < 1e-9)).toBe(true);
    expect(d.earth.points[0][0]).toBeCloseTo(2.2, 3);
    expect(earthTrack(series).points[0][0]).toBeCloseTo(384_400 / MOON_RADIUS_KM, 6);
  });
  it('draws the Moon orbit ring through the Moon at the current time', () => {
    const e: V3 = [384_400, 0, 0];
    const ring = moonOrbitRing(e, 5 * DAY, 0, 10 * DAY, DAY / 4);
    expect(len(ring.points[indexAt(ring, 5 * DAY)])).toBeLessThan(1e-6); // the Moon is at the origin now
    const radius = 384_400 / MOON_RADIUS_KM;
    for (const p of ring.points) expect(Math.hypot(p[0] - radius, p[1], p[2])).toBeCloseTo(radius, 6);
    // a full sidereal month later the ring is back at the start
    const full = moonOrbitRing(e, 0, 0, SIDEREAL_MONTH_D * DAY, SIDEREAL_MONTH_D * DAY);
    expect(len(full.points[1])).toBeLessThan(1e-3);
  });
  it('draws Earth\'s orbit tangent through Earth, perpendicular to the Sun direction', () => {
    const t = earthOrbitTangent([384_400, 0, 0], [1, 0, 0], 0, 300);
    const mid = t.points[12];
    expect(mid[0]).toBeCloseTo(384_400 / MOON_RADIUS_KM, 6);
    expect(Math.abs((t.points[24][0] - t.points[0][0]))).toBeLessThan(1e-6); // no component along the Sun direction
    expect(t.timesMs[24]).toBeGreaterThan(t.timesMs[0]);
  });
  it('interpolates a position at a time', () => {
    const d = earthTrack(series);
    const p = pointAt(d, 0.5 * DAY)!;
    expect(p[1]).toBeCloseTo((d.points[0][1] + d.points[1][1]) / 2, 9);
    expect(pointAt({ points: [], timesMs: [] }, 0)).toBeNull();
    expect(pointAt(d, -1)).toEqual(d.points[0]);
  });
});
