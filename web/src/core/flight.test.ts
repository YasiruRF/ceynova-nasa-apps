import { describe, expect, it } from 'vitest';
import { DAY_MS, MEAN_EARTH_MOON_KM, bezier, earthMoonDistanceKm, flightPlan, missionAt, pathFraction, transferMetrics, type P2 } from './flight';

const T = Date.UTC(2027, 9, 3);
describe('flight and time path', () => {
  it('puts launch transit days before touchdown and phases in order', () => {
    const p = flightPlan(T, 4, 14);
    expect(p.launchMs).toBe(T - 4 * DAY_MS);
    expect(p.surfaceEndMs).toBe(T + 14 * DAY_MS);
    const times = p.phases.map((x) => x.atMs);
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(p.phases[0].relDays).toBeCloseTo(-4);
    expect(p.phases[p.phases.length - 1].relDays).toBeCloseTo(0);
  });
  it('moves fast leaving Earth and slow arriving, and stays within 0 to 1', () => {
    expect(pathFraction(0)).toBe(0);
    expect(pathFraction(1)).toBe(1);
    expect(pathFraction(0.25)).toBeGreaterThan(0.25);
    expect(pathFraction(2)).toBe(1);
    expect(pathFraction(-1)).toBe(0);
  });
  it('samples a cubic curve and its direction', () => {
    const c: [P2, P2, P2, P2] = [[0, 0], [10, 0], [20, 0], [30, 0]];
    expect(bezier(c, 0).x).toBe(0);
    expect(bezier(c, 1).x).toBe(30);
    expect(bezier(c, 0.5).angleDeg).toBeCloseTo(0);
    const d: [P2, P2, P2, P2] = [[0, 0], [0, 10], [0, 20], [0, 30]];
    expect(bezier(d, 0.3).angleDeg).toBeCloseTo(90);
  });
  it('says whether the mission is in transit or on the surface', () => {
    const p = flightPlan(T, 4, 14);
    expect(missionAt(p, T - 2 * DAY_MS)).toMatchObject({ stage: 'transit', transitFraction: 0.5 });
    expect(missionAt(p, T - 9 * DAY_MS).transitFraction).toBe(0);
    expect(missionAt(p, T + 3 * DAY_MS)).toMatchObject({ stage: 'surface', transitFraction: 1, surfaceDays: 3 });
  });
  it('computes Earth–Moon distance from ephemeris or falls back to mean', () => {
    expect(earthMoonDistanceKm(T, () => null)).toEqual({ km: MEAN_EARTH_MOON_KM, source: 'mean' });
    const d = earthMoonDistanceKm(T, () => ({
      sunUnit: [1, 0, 0],
      sunDistKm: 1.5e8,
      earthKm: [300_000, 200_000, 0],
    }));
    expect(d.source).toBe('ephemeris');
    expect(d.km).toBeCloseTo(Math.hypot(300_000, 200_000), 5);
  });
  it('estimates Hohmann transfer time, TLI/LOI delta-v, and vis-viva speed', () => {
    const m = transferMetrics(384_400);
    expect(m.hohmannDays).toBeGreaterThan(4.7);
    expect(m.hohmannDays).toBeLessThan(5.2);
    expect(m.tliDvKmS).toBeGreaterThan(3.0);
    expect(m.tliDvKmS).toBeLessThan(3.3);
    expect(m.loiDvKmS).toBeGreaterThan(0.7);
    expect(m.loiDvKmS).toBeLessThan(1.0);
    expect(m.speedAt(0).speedKmS).toBeGreaterThan(m.speedAt(1).speedKmS);
  });
});
