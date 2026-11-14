import { describe, expect, it } from 'vitest';
import { QualityController } from './quality';

describe('QualityController', () => {
  it('caps DPR at 2 by default', () => {
    const q = new QualityController({ search: '' });
    expect(q.effectiveDpr(3)).toBe(2);
    expect(q.effectiveDpr(1.5)).toBe(1.5);
  });

  it('scales resolution down after sustained slow frames and back up on fast frames', () => {
    const q = new QualityController({ search: '', targetFrameMs: 16 });
    let changed = false;
    for (let i = 0; i < 10; i++) {
      changed = q.recordFrameMs(30) || changed;
    }
    expect(changed).toBe(true);
    expect(q.getState().resolutionScale).toBe(0.9);

    let recovered = false;
    for (let i = 0; i < 30; i++) {
      recovered = q.recordFrameMs(8) || recovered;
    }
    expect(recovered).toBe(true);
    expect(q.getState().resolutionScale).toBe(1.0);
  });

  it('honours ?scale= and ?dpr= query overrides', () => {
    const q = new QualityController({ search: '?dpr=1&scale=0.6' });
    expect(q.getState().dprCap).toBe(1);
    expect(q.getState().resolutionScale).toBe(0.6);
    expect(q.effectiveDpr(2)).toBeCloseTo(0.6);
    expect(q.recordFrameMs(50)).toBe(false);
  });
});
