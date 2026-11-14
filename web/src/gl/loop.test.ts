import { describe, expect, it, vi } from 'vitest';
import { RenderLoop, type LoopScheduler } from './loop';

function createFakeScheduler() {
  let nextId = 1;
  let hidden = false;
  const callbacks = new Map<number, (nowMs: number) => void>();

  const scheduler: LoopScheduler = {
    requestFrame: (cb) => {
      const id = nextId++;
      callbacks.set(id, cb);
      return id;
    },
    cancelFrame: (id) => {
      callbacks.delete(id);
    },
    isHidden: () => hidden,
  };

  return {
    scheduler,
    setHidden: (v: boolean) => {
      hidden = v;
    },
    pendingCount: () => callbacks.size,
    flushFrame: (nowMs: number) => {
      const first = callbacks.entries().next();
      if (first.done) return;
      const [id, cb] = first.value;
      callbacks.delete(id);
      cb(nowMs);
    },
  };
}

describe('RenderLoop', () => {
  it('renders only when invalidated in on-demand mode', () => {
    const fake = createFakeScheduler();
    const onFrame = vi.fn();
    const loop = new RenderLoop({ onFrame }, fake.scheduler);

    loop.invalidate();
    expect(fake.pendingCount()).toBe(1);

    fake.flushFrame(100);
    expect(onFrame).toHaveBeenCalledTimes(1);
    expect(fake.pendingCount()).toBe(0);

    loop.invalidate();
    fake.flushFrame(116);
    expect(onFrame).toHaveBeenCalledTimes(2);
    loop.dispose();
  });

  it('pauses when hidden and resumes on visibility restore', () => {
    const fake = createFakeScheduler();
    const onFrame = vi.fn();
    const loop = new RenderLoop({ onFrame }, fake.scheduler);

    loop.setContinuous(true);
    expect(fake.pendingCount()).toBe(1);

    fake.setHidden(true);
    loop.handleVisibilityChange();
    expect(fake.pendingCount()).toBe(0);

    fake.setHidden(false);
    loop.handleVisibilityChange();
    expect(fake.pendingCount()).toBe(1);
    loop.dispose();
  });

  it('computes FPS over a 500ms window', () => {
    const fake = createFakeScheduler();
    const onFps = vi.fn();
    const loop = new RenderLoop({ onFrame: () => {}, onFps }, fake.scheduler);

    loop.setContinuous(true);
    for (let t = 0; t <= 500; t += 20) {
      fake.flushFrame(t);
    }
    expect(onFps).toHaveBeenCalled();
    expect(loop.getFps()).toBeGreaterThan(0);
    loop.dispose();
  });
});
