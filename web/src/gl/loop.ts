export interface LoopCallbacks {
  onFrame: (dtSec: number, fps: number) => void;
  onFps?: (fps: number) => void;
}

export interface LoopScheduler {
  requestFrame: (cb: (nowMs: number) => void) => number;
  cancelFrame: (id: number) => void;
  isHidden: () => boolean;
}

const defaultScheduler: LoopScheduler = {
  requestFrame: (cb) => window.requestAnimationFrame(cb),
  cancelFrame: (id) => window.cancelAnimationFrame(id),
  isHidden: () => typeof document !== 'undefined' && document.hidden,
};

/**
 * Render-on-demand loop with tab-visibility pause and rolling FPS counter
 * per docs/CONTRACTS.md §8 and docs/PHASES.md T0.5.
 */
export class RenderLoop {
  private readonly callbacks: LoopCallbacks;
  private readonly scheduler: LoopScheduler;
  private rafId: number | null = null;
  private dirty = true;
  private continuous = false;
  private disposed = false;
  private lastFrameMs: number | null = null;
  private fps = 0;
  private frameCount = 0;
  private fpsWindowStartMs: number | null = null;

  constructor(callbacks: LoopCallbacks, scheduler: LoopScheduler = defaultScheduler) {
    this.callbacks = callbacks;
    this.scheduler = scheduler;
  }

  getFps(): number {
    return this.fps;
  }

  setContinuous(enabled: boolean): void {
    this.continuous = enabled;
    if (enabled) this.invalidate();
  }

  /** Marks the scene dirty and schedules a frame if not paused/hidden. */
  invalidate(): void {
    if (this.disposed) return;
    this.dirty = true;
    this.scheduleNext();
  }

  /** Call when document visibility changes (e.g. visibilitychange event). */
  handleVisibilityChange(): void {
    if (this.disposed) return;
    if (this.scheduler.isHidden()) {
      if (this.rafId !== null) {
        this.scheduler.cancelFrame(this.rafId);
        this.rafId = null;
      }
      this.lastFrameMs = null;
      this.fpsWindowStartMs = null;
      this.frameCount = 0;
    } else if (this.dirty || this.continuous) {
      this.scheduleNext();
    }
  }

  dispose(): void {
    this.disposed = true;
    if (this.rafId !== null) {
      this.scheduler.cancelFrame(this.rafId);
      this.rafId = null;
    }
  }

  private scheduleNext(): void {
    if (this.disposed || this.rafId !== null || this.scheduler.isHidden()) {
      return;
    }
    this.rafId = this.scheduler.requestFrame((nowMs) => this.tick(nowMs));
  }

  private tick(nowMs: number): void {
    this.rafId = null;
    if (this.disposed || this.scheduler.isHidden()) return;

    const dtSec = this.lastFrameMs === null ? 0 : Math.max(0, (nowMs - this.lastFrameMs) / 1000);
    this.lastFrameMs = nowMs;

    if (this.fpsWindowStartMs === null) {
      this.fpsWindowStartMs = nowMs;
    }
    this.frameCount += 1;
    const elapsedMs = nowMs - this.fpsWindowStartMs;
    if (elapsedMs >= 500) {
      this.fps = Math.round((this.frameCount * 1000) / elapsedMs);
      this.frameCount = 0;
      this.fpsWindowStartMs = nowMs;
      this.callbacks.onFps?.(this.fps);
    }

    if (this.dirty || this.continuous) {
      this.dirty = false;
      this.callbacks.onFrame(dtSec, this.fps);
    }

    if (this.dirty || this.continuous) {
      this.scheduleNext();
    }
  }
}
