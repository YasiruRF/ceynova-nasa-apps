export interface QualityOptions {
  dprCap?: number;
  minScale?: number;
  maxScale?: number;
  targetFrameMs?: number;
  search?: string;
}

export interface QualityState {
  dprCap: number;
  resolutionScale: number;
  lockedScale: boolean;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function parseOverride(search: string, key: string): number | null {
  if (!search) return null;
  const params = new URLSearchParams(search);
  const raw = params.get(key);
  if (raw === null) return null;
  const num = Number(raw);
  return Number.isFinite(num) && num > 0 ? num : null;
}

/**
 * Manages capped device pixel ratio and dynamic resolution scaling
 * per docs/CONTRACTS.md §8 (DPR cap starts at 2; optional URL overrides).
 */
export class QualityController {
  private readonly minScale: number;
  private readonly maxScale: number;
  private readonly targetFrameMs: number;
  private state: QualityState;
  private slowFrames = 0;
  private fastFrames = 0;

  constructor(opts: QualityOptions = {}) {
    const search = opts.search ?? (typeof window !== 'undefined' ? window.location.search : '');
    const dprOverride = parseOverride(search, 'dpr');
    const scaleOverride = parseOverride(search, 'scale');

    this.minScale = opts.minScale ?? 0.5;
    this.maxScale = opts.maxScale ?? 1.0;
    this.targetFrameMs = opts.targetFrameMs ?? 20; // ~50 fps threshold before downscaling

    this.state = {
      dprCap: dprOverride ?? opts.dprCap ?? 2,
      resolutionScale: scaleOverride !== null ? clamp(scaleOverride, this.minScale, this.maxScale) : this.maxScale,
      lockedScale: scaleOverride !== null,
    };
  }

  getState(): QualityState {
    return { ...this.state };
  }

  effectiveDpr(devicePixelRatio: number): number {
    const dpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
    return Math.min(dpr, this.state.dprCap) * this.state.resolutionScale;
  }

  /**
   * Adjusts resolutionScale based on recent frame duration (ms).
   * Returns true if resolutionScale changed.
   */
  recordFrameMs(frameMs: number): boolean {
    if (this.state.lockedScale || !Number.isFinite(frameMs) || frameMs < 0) {
      return false;
    }

    if (frameMs > this.targetFrameMs * 1.25) {
      this.slowFrames += 1;
      this.fastFrames = 0;
      if (this.slowFrames >= 10) {
        this.slowFrames = 0;
        const next = clamp(Number((this.state.resolutionScale - 0.1).toFixed(2)), this.minScale, this.maxScale);
        if (next !== this.state.resolutionScale) {
          this.state.resolutionScale = next;
          return true;
        }
      }
    } else if (frameMs < this.targetFrameMs * 0.75) {
      this.fastFrames += 1;
      this.slowFrames = 0;
      if (this.fastFrames >= 30) {
        this.fastFrames = 0;
        const next = clamp(Number((this.state.resolutionScale + 0.1).toFixed(2)), this.minScale, this.maxScale);
        if (next !== this.state.resolutionScale) {
          this.state.resolutionScale = next;
          return true;
        }
      }
    } else {
      this.slowFrames = 0;
      this.fastFrames = 0;
    }

    return false;
  }
}
