import { describe, expect, it } from 'vitest';
import { bodyRect, drawOrder, lookAt, placeBodies, tierDefines, type FrameInputs } from './bodies';
import { SYSTEM_EARTH_DISTANCE, SYSTEM_SUN_DISTANCE, SYSTEM_SUN_RADIUS } from './scales';
import { dot, length, type Vec3 } from './math';
import { withDefines } from './program';
import { EARTH_RADIUS, MOON_RADIUS_KM, SUN_RADIUS } from './scales';
import { fitSize } from './texture';

const inputs: FrameInputs = {
  sunDir: [0, 1, 0],
  earthPosKm: [384_400, 0, 0],
  sunDistKm: 149_597_870.7,
  earthRot: [1, 0, 0, 0, 1, 0, 0, 0, 1],
  timeS: 0,
};
const TAN = Math.tan(Math.PI / 6);

describe('placeBodies', () => {
  it('puts the bodies at true scale in Moon radii', () => {
    const [moon, earth, sun] = placeBodies(inputs);
    expect(moon.pos).toEqual([0, 0, 0]);
    expect(moon.radius).toBe(1);
    expect(earth.pos[0]).toBeCloseTo(384_400 / MOON_RADIUS_KM, 9);
    expect(earth.radius).toBeCloseTo(EARTH_RADIUS, 12);
    expect(length(sun.pos)).toBeCloseTo(149_597_870.7 / MOON_RADIUS_KM, 4);
    expect(sun.radius).toBeCloseTo(SUN_RADIUS, 9);
    // The Sun's direction from the Moon is exactly uSunDir.
    expect(dot(sun.pos, [0, 1, 0]) / length(sun.pos)).toBeCloseTo(1, 12);
  });
});

describe('drawOrder', () => {
  it('draws the farthest body first', () => {
    const order = drawOrder(placeBodies(inputs), [-5, 0, 0]).map((b) => b.kind);
    expect(order).toEqual(['sun', 'earth', 'moon']);
  });
});

describe('lookAt', () => {
  it('builds a unit, orthogonal, right-handed basis', () => {
    const cam = lookAt([3, 1, 2], [0, 0, 0], [0, 0, 1], TAN);
    for (const v of [cam.right, cam.up, cam.forward]) expect(length(v)).toBeCloseTo(1, 12);
    expect(dot(cam.right, cam.up)).toBeCloseTo(0, 12);
    expect(dot(cam.right, cam.forward)).toBeCloseTo(0, 12);
    expect(cam.up[2]).toBeGreaterThan(0);
  });
});

describe('bodyRect', () => {
  const cam = lookAt([0, 0, 0], [1, 0, 0], [0, 0, 1], TAN);

  it('is centred and the right size for a sphere straight ahead', () => {
    const r = bodyRect([10, 0, 0], 1, cam, 1, 0)!;
    const expected = Math.tan(Math.asin(1 / 10)) / TAN;
    expect(r[0]).toBeCloseTo(-expected, 9);
    expect(r[2]).toBeCloseTo(expected, 9);
    expect(r[1]).toBeCloseTo(-expected, 9);
    expect(r[3]).toBeCloseTo(expected, 9);
  });

  it('contains every point of the sphere outline', () => {
    const centre: Vec3 = [8, 2.5, -1.5];
    const r = bodyRect(centre, 1, cam, 16 / 9, 0)!;
    for (let i = 0; i < 400; i++) {
      const a = i * 0.7;
      const b = i * 0.31;
      const p: Vec3 = [
        centre[0] + Math.cos(a) * Math.cos(b),
        centre[1] + Math.sin(a) * Math.cos(b),
        centre[2] + Math.sin(b),
      ];
      const z = dot(p, cam.forward);
      const x = dot(p, cam.right) / z / (TAN * (16 / 9));
      const y = dot(p, cam.up) / z / TAN;
      expect(x).toBeGreaterThanOrEqual(r[0] - 1e-9);
      expect(x).toBeLessThanOrEqual(r[2] + 1e-9);
      expect(y).toBeGreaterThanOrEqual(r[1] - 1e-9);
      expect(y).toBeLessThanOrEqual(r[3] + 1e-9);
    }
  });

  it('returns null behind the camera and off screen', () => {
    expect(bodyRect([-10, 0, 0], 1, cam, 1)).toBeNull();
    expect(bodyRect([10, 0, 60], 1, cam, 1)).toBeNull();
  });

  it('covers the screen when the camera is inside the bound', () => {
    expect(bodyRect([0.2, 0, 0], 1, cam, 1)).toEqual([-1, -1, 1, 1]);
  });

  it('still frames the Sun from one astronomical unit away', () => {
    const d = 149_597_870.7 / MOON_RADIUS_KM;
    const r = bodyRect([d, 0, 0], SUN_RADIUS, cam, 1, 0)!;
    // Angular radius of the Sun at 1 au is about 0.2666 degrees.
    expect(Math.atan(r[2] * TAN) * (180 / Math.PI)).toBeCloseTo(0.2666, 3);
  });
});

describe('tiers and helpers', () => {
  it('the low tier does less work than the high tier', () => {
    const step = (t: 'high' | 'low') => Number(tierDefines(t).find((d) => d.startsWith('VIEW_STEPS'))!.split(' ')[1]);
    expect(step('low')).toBeLessThan(step('high'));
    expect(tierDefines('low')).not.toContain('CLOUD_WARP');
  });

  it('withDefines puts defines right after the version line', () => {
    expect(withDefines('#version 300 es\nvoid main(){}', ['LDR', 'N 4'])).toBe(
      '#version 300 es\n#define LDR\n#define N 4\nvoid main(){}',
    );
    expect(() => withDefines('void main(){}', [])).toThrow();
  });

  it('fitSize shrinks only when the device limit requires it', () => {
    expect(fitSize(4096, 2048, 8192)).toEqual([4096, 2048]);
    expect(fitSize(4096, 2048, 2048)).toEqual([2048, 1024]);
  });
});

describe('placeBodies at system scale', () => {
  const dirOf = (v: [number, number, number]) => {
    const l = length(v);
    return [v[0] / l, v[1] / l, v[2] / l];
  };
  it('is the true layout at mix 0 and the not-to-scale layout at mix 1', () => {
    const truth = placeBodies(inputs, 0);
    const none = placeBodies(inputs);
    expect(none).toEqual(truth);
    const [moon, earth, sun] = placeBodies(inputs, 1);
    expect(moon.radius).toBe(1);
    expect(length(earth.pos)).toBeCloseTo(SYSTEM_EARTH_DISTANCE, 9);
    expect(length(sun.pos)).toBeCloseTo(SYSTEM_SUN_DISTANCE, 9);
    expect(sun.radius).toBeCloseTo(SYSTEM_SUN_RADIUS, 9);
    expect(earth.radius).toBeCloseTo(EARTH_RADIUS, 9); // Earth keeps its true size against the Moon
  });
  it('never moves a body off its direction from the Moon, so the lighting cannot jump', () => {
    const truth = placeBodies(inputs, 0);
    for (const k of [0.1, 0.35, 0.5, 0.8, 1]) {
      const mixed = placeBodies(inputs, k);
      for (const i of [1, 2]) {
        const a = dirOf(truth[i].pos);
        const b = dirOf(mixed[i].pos);
        expect(b[0]).toBeCloseTo(a[0], 9);
        expect(b[1]).toBeCloseTo(a[1], 9);
        expect(b[2]).toBeCloseTo(a[2], 9);
      }
    }
  });
  it('changes smoothly: distances shrink monotonically as the mix rises', () => {
    let prev = Infinity;
    for (let k = 0; k <= 1.0001; k += 0.1) {
      const d = length(placeBodies(inputs, k)[1].pos);
      expect(d).toBeLessThanOrEqual(prev + 1e-9);
      prev = d;
    }
  });
  it('clamps a mix outside 0 to 1', () => {
    expect(placeBodies(inputs, -3)).toEqual(placeBodies(inputs, 0));
    expect(placeBodies(inputs, 7)).toEqual(placeBodies(inputs, 1));
  });
});
