import { describe, expect, it } from 'vitest';
import { Inertia } from './inertia';

function make(disabled = false) {
  const moved = { x: 0, y: 0 };
  const inertia = new Inertia((dx, dy) => { moved.x += dx; moved.y += dy; }, () => disabled);
  return { inertia, moved };
}

describe('Inertia', () => {
  it('glides after a fast drag and then stops', () => {
    const { inertia, moved } = make();
    inertia.track(10, 0, 1000);
    inertia.track(10, 0, 1016);
    expect(inertia.active()).toBe(true);
    let steps = 0;
    while (inertia.step(16) && steps < 1000) steps++;
    expect(moved.x).toBeGreaterThan(0);
    expect(inertia.active()).toBe(false);
    expect(steps).toBeLessThan(1000);
  });

  it('does not glide when the pointer was held still before release', () => {
    const { inertia } = make();
    inertia.track(10, 0, 1000);
    inertia.track(10, 0, 1016);
    inertia.release(1500);
    expect(inertia.active()).toBe(false);
  });

  it('does not glide with reduced motion', () => {
    const { inertia } = make(true);
    inertia.track(10, 0, 1000);
    inertia.track(10, 0, 1016);
    inertia.release(1020);
    expect(inertia.active()).toBe(false);
  });

  it('cancel stops the glide', () => {
    const { inertia } = make();
    inertia.track(10, 0, 1000);
    inertia.track(10, 0, 1016);
    inertia.cancel();
    expect(inertia.step(16)).toBe(false);
  });
});
