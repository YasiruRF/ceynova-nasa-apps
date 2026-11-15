/**
 * Drag momentum for camera panning. Feed it pointer deltas while dragging; on release it
 * keeps calling `apply(dx, dy)` with decaying deltas until the speed is negligible.
 * Pure maths plus an rAF loop; `step` is exposed so tests need no timers.
 */

/** Velocity decay time constant (ms). Larger = longer glide. */
export const INERTIA_TAU_MS = 320;
/** Below this speed (px per ms) the glide stops. */
const STOP_SPEED = 0.01;
/** A pause this long before release means the user held still: no glide. */
const HOLD_MS = 90;

export interface InertiaOptions {
  tauMs?: number;
  stopSpeed?: number;
}

export class Inertia {
  private vx = 0;
  private vy = 0;
  private lastMs = 0;
  private raf: number | null = null;
  private readonly tauMs: number;
  private readonly stopSpeed: number;

  constructor(
    private readonly apply: (dx: number, dy: number) => void,
    private readonly disabled: () => boolean = () =>
      typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true,
    options: InertiaOptions = {},
  ) {
    this.tauMs = options.tauMs ?? INERTIA_TAU_MS;
    this.stopSpeed = options.stopSpeed ?? STOP_SPEED;
  }

  /** Call on every drag move with the pixel delta since the previous move. */
  track(dx: number, dy: number, nowMs: number): void {
    this.cancel();
    const dt = nowMs - this.lastMs;
    if (this.lastMs === 0 || dt > HOLD_MS) {
      this.vx = 0;
      this.vy = 0;
    } else if (dt > 0) {
      this.vx = 0.6 * (dx / dt) + 0.4 * this.vx;
      this.vy = 0.6 * (dy / dt) + 0.4 * this.vy;
    }
    this.lastMs = nowMs;
  }

  /** Call when the last pointer lifts. Starts the glide if the pointer was still moving. */
  release(nowMs: number): void {
    if (this.disabled() || nowMs - this.lastMs > HOLD_MS) this.stopVelocity();
    this.lastMs = 0;
    if (!this.active()) return;
    let prev = nowMs;
    const tick = (t: number) => {
      this.raf = null;
      if (this.step(Math.min(t - prev, 50))) {
        prev = t;
        this.raf = window.requestAnimationFrame(tick);
      }
    };
    this.raf = window.requestAnimationFrame(tick);
  }

  /** Advances the glide by `dtMs`. Returns true while still moving. */
  step(dtMs: number): boolean {
    if (!this.active()) return false;
    this.apply(this.vx * dtMs, this.vy * dtMs);
    const k = Math.exp(-dtMs / this.tauMs);
    this.vx *= k;
    this.vy *= k;
    if (!this.active()) {
      this.stopVelocity();
      return false;
    }
    return true;
  }

  active(): boolean {
    return Math.hypot(this.vx, this.vy) > this.stopSpeed;
  }

  /** Stop any glide now (new touch, view reset, dispose). */
  cancel(): void {
    if (this.raf !== null && typeof window !== 'undefined') window.cancelAnimationFrame(this.raf);
    this.raf = null;
    this.stopVelocity();
  }

  private stopVelocity(): void {
    this.vx = 0;
    this.vy = 0;
  }
}
