import { describe, expect, it } from 'vitest';
import { buildPaths } from './skyTrack';

const proj = (az: number, el: number) => ({ x: az / 360, y: 0.5 - el / 180, visible: az < 300 });

describe('buildPaths', () => {
  it('splits a rising path into below then above, joined at the crossing', () => {
    const p = buildPaths([{ azDeg: 10, elDeg: -5 }, { azDeg: 20, elDeg: 5 }, { azDeg: 30, elDeg: 10 }], proj, 360, 180);
    expect(p.below.startsWith('M10.0')).toBe(true);
    expect(p.above.startsWith('M10.0')).toBe(true); // starts from the previous (below) point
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
