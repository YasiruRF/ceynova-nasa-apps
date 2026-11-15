import { describe, expect, it } from 'vitest';
import { buildPaths, closeLoop, type SkyPoint } from './skyTrack';

const proj = (az: number, el: number) => ({ x: az / 360, y: 0.5 - el / 180, visible: az < 300 });

describe('buildPaths', () => {
  it('splits a rising path into below then above, joined at the crossing', () => {
    const p = buildPaths([{ azDeg: 10, elDeg: -5 }, { azDeg: 20, elDeg: 5 }, { azDeg: 30, elDeg: 10 }], proj, 360, 180);
    // el goes -5 -> 5, so the crossing is halfway between az 10 and 20 (x = 15, y = 90 = el 0).
    expect(p.below).toBe('M10.0 95.0L15.0 90.0');
    expect(p.above.startsWith('M15.0 90.0L20.0')).toBe(true);
    expect(p.above).toContain('L30.0');
  });

  it('breaks the run at invisible and non-finite points', () => {
    const p = buildPaths(
      [{ azDeg: 10, elDeg: 5 }, { azDeg: 350, elDeg: 5 }, { azDeg: 20, elDeg: 5 }, { azDeg: NaN, elDeg: 5 }, { azDeg: 30, elDeg: 5 }],
      proj, 360, 180,
    );
    expect((p.above.match(/M/g) ?? []).length).toBe(3);
  });

  it('returns empty strings for no points', () => {
    expect(buildPaths([], proj, 100, 100)).toEqual({ above: '', below: '' });
  });
});

describe('closeLoop', () => {
  // A circle of radius 10 deg centred at el 40, sampled every 3 deg, then 40 more samples of overshoot.
  const circle: SkyPoint[] = Array.from({ length: 160 }, (_, i) => {
    const a = (i * 3 * Math.PI) / 180;
    return { azDeg: 180 + 10 * Math.cos(a), elDeg: 40 + 10 * Math.sin(a) };
  });

  it('cuts at the sample nearest the start and closes onto the first point', () => {
    const out = closeLoop(circle, 100);
    expect(out.length).toBe(122); // samples 0..120 (one full turn) plus the closing point
    expect(out.at(-1)).toEqual(out[0]);
    expect(out.at(-2)).toEqual(circle[120]);
  });

  it('leaves the track alone if the start is unusable or nothing later qualifies', () => {
    expect(closeLoop([{ azDeg: NaN, elDeg: 0 }, { azDeg: 1, elDeg: 1 }], 0)).toHaveLength(2);
    expect(closeLoop(circle.slice(0, 50), 100)).toHaveLength(50);
  });

  it('measures across the 0/360 azimuth wrap', () => {
    const pts: SkyPoint[] = [{ azDeg: 359.9, elDeg: 10 }, { azDeg: 100, elDeg: 10 }, { azDeg: 0.1, elDeg: 10 }, { azDeg: 200, elDeg: 10 }];
    expect(closeLoop(pts, 1)).toHaveLength(4); // keeps 0..2, then adds the first point
  });
});

describe('closeLoop drift removal', () => {
  // A circle whose end has drifted 0.4 deg in elevation and 0.3 deg in azimuth from its start.
  const drifting: SkyPoint[] = Array.from({ length: 160 }, (_, i) => {
    const a = (i * 3 * Math.PI) / 180;
    const f = Math.min(i, 120) / 120;
    return { azDeg: 180 + 10 * Math.cos(a) + 0.3 * f, elDeg: 40 + 10 * Math.sin(a) + 0.4 * f };
  });

  it('closes exactly: first point equals the last two', () => {
    const out = closeLoop(drifting, 100);
    expect(out.at(-1)).toEqual(out[0]);
    expect(out.at(-2)?.azDeg).toBeCloseTo(out[0].azDeg, 9);
    expect(out.at(-2)?.elDeg).toBeCloseTo(out[0].elDeg, 9);
  });

  it('leaves the anchor point untouched and moves no point by more than the drift', () => {
    const out = closeLoop(drifting, 100, 60);
    expect(out[60]).toEqual(drifting[60]);
    for (let i = 0; i <= 120; i++) {
      expect(Math.hypot(out[i].azDeg - drifting[i].azDeg, out[i].elDeg - drifting[i].elDeg)).toBeLessThanOrEqual(0.5 + 1e-9);
    }
  });
});
