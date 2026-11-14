import type { EphemerisSample, Site } from '../../core/types';
import { BodyRenderer, lookAt, type Camera, type FrameInputs, type QualityTier } from '../bodies';
import { createGlContext } from '../context';
import { RenderLoop } from '../loop';
import { dot, sub, type Vec3 } from '../math';
import { PostChain, pickHdrFormat } from '../post/chain';
import { QualityController } from '../quality';

/**
 * Moon-scale scene (T4.3): the Moon sphere at 1 world unit = 1 Moon radius, lit from
 * uSunDir, with an orbit camera. Site pins are DOM elements placed from `placePins`
 * (HUD text is DOM, CONTRACTS section 8). The scene draws; it never decides visibility.
 */

const DEG = Math.PI / 180;
const FOV_DEG = 38;
export const TAN_HALF_FOV = Math.tan((FOV_DEG * DEG) / 2);

/** Where the camera is: the point on the Moon below it, and its distance in Moon radii. */
export interface OrbitState {
  lonDeg: number;
  latDeg: number;
  distance: number;
}

/** Neutral default (Part 1): over the centre of the near side, north up, no tilt. */
export const DEFAULT_ORBIT: OrbitState = { lonDeg: 0, latDeg: 0, distance: 3.4 };
export const MIN_DISTANCE = 1.35;
export const MAX_DISTANCE = 9;
const MAX_LAT = 85;

/** Unit vector in MOON_ME for a latitude and east longitude (CONTRACTS section 1). */
export function unitFromLatLon(latDeg: number, lonDegEast: number): Vec3 {
  const lat = latDeg * DEG;
  const lon = lonDegEast * DEG;
  return [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
}

/** Latitude and east longitude (-180..180) of a direction in MOON_ME. */
export function latLonFromUnit(v: Vec3): { latDeg: number; lonDegEast: number } {
  const r = Math.hypot(v[0], v[1], v[2]) || 1;
  return { latDeg: Math.asin(v[2] / r) / DEG, lonDegEast: Math.atan2(v[1], v[0]) / DEG };
}

export function clampOrbit(o: OrbitState): OrbitState {
  return {
    lonDeg: ((((o.lonDeg + 180) % 360) + 360) % 360) - 180,
    latDeg: Math.max(-MAX_LAT, Math.min(MAX_LAT, o.latDeg)),
    distance: Math.max(MIN_DISTANCE, Math.min(MAX_DISTANCE, o.distance)),
  };
}

export function orbitCamera(o: OrbitState): Camera {
  const dir = unitFromLatLon(o.latDeg, o.lonDeg);
  const eye: Vec3 = [dir[0] * o.distance, dir[1] * o.distance, dir[2] * o.distance];
  return lookAt(eye, [0, 0, 0], [0, 0, 1], TAN_HALF_FOV);
}

/** Blend between two orbits, taking the short way round in longitude. k = 0 is `a`, 1 is `b`. */
export function mixOrbit(a: OrbitState, b: OrbitState, k: number): OrbitState {
  const dLon = ((((b.lonDeg - a.lonDeg + 180) % 360) + 360) % 360) - 180;
  return {
    lonDeg: a.lonDeg + dLon * k,
    latDeg: a.latDeg + (b.latDeg - a.latDeg) * k,
    distance: a.distance + (b.distance - a.distance) * k,
  };
}

/** Fast start, long soft settle: close to the design language's cubic-bezier(.16, 1, .3, 1). */
export function easeOut(t: number): number {
  return t >= 1 ? 1 : t <= 0 ? 0 : 1 - Math.pow(2, -10 * t);
}

/**
 * Renderer inputs from an ephemeris sample. The Sun direction is passed through
 * untouched, so the terminator on screen is the Sun direction at the clock time.
 * Earth is not drawn at this scale, so its rotation is left as identity.
 */
export function frameInputsFromSample(sample: EphemerisSample, timeS: number): FrameInputs {
  return {
    sunDir: [sample.sunUnit[0], sample.sunUnit[1], sample.sunUnit[2]],
    earthPosKm: [sample.earthKm[0], sample.earthKm[1], sample.earthKm[2]],
    sunDistKm: sample.sunDistKm,
    earthRot: [1, 0, 0, 0, 1, 0, 0, 0, 1],
    timeS,
  };
}

export interface PinPlacement {
  id: string;
  /** position as a fraction of the canvas, x right, y down */
  x: number;
  y: number;
  /** on the side of the Moon facing the camera, and inside the frame */
  visible: boolean;
  /** distance from the camera, Moon radii; smaller is nearer */
  depth: number;
}

/** One placement per site, in catalogue order. */
export function placePins(
  sites: ReadonlyArray<Pick<Site, 'id' | 'latDeg' | 'lonDegEast'>>,
  cam: Camera,
  aspect: number,
): PinPlacement[] {
  return sites.map((s) => {
    const p = unitFromLatLon(s.latDeg, s.lonDegEast);
    const rel = sub(p, cam.pos);
    const z = dot(rel, cam.forward);
    const facing = dot(p, sub(cam.pos, p)) > 0; // camera is above the pin's local horizon
    const nx = z > 0 ? dot(rel, cam.right) / (z * cam.tanHalfFov * aspect) : 2;
    const ny = z > 0 ? dot(rel, cam.up) / (z * cam.tanHalfFov) : 2;
    const inside = Math.abs(nx) <= 1 && Math.abs(ny) <= 1;
    return { id: s.id, x: (nx + 1) / 2, y: (1 - ny) / 2, visible: facing && inside, depth: Math.hypot(...rel) };
  });
}

/**
 * Which pin labels to show so they do not overprint: nearest pins first, and
 * `always` (the selected pin) wins. Sizes are in CSS pixels.
 */
export function visibleLabels(
  pins: PinPlacement[],
  width: number,
  height: number,
  always: string | null,
  box: { w: number; h: number } = { w: 190, h: 34 },
): Set<string> {
  const shown: PinPlacement[] = [];
  const order = [...pins]
    .filter((p) => p.visible)
    .sort((a, b) => (a.id === always ? -1 : b.id === always ? 1 : a.depth - b.depth));
  for (const p of order) {
    const clash = shown.some((q) => Math.abs((q.x - p.x) * width) < box.w && Math.abs((q.y - p.y) * height) < box.h);
    if (!clash || p.id === always) shown.push(p);
  }
  return new Set(shown.map((p) => p.id));
}

export interface MoonSceneOptions {
  tier: QualityTier;
  forceLdr?: boolean;
  /** Called after every drawn frame with the camera that was used. */
  onFrame?: (cam: Camera, cssWidth: number, cssHeight: number) => void;
}

const INTRO_MS = 2600;
const FLY_MS = 1500;

/** Owns the WebGL state for the Moon-scale view. Create with `MoonScene.create`. */
export class MoonScene {
  static create(canvas: HTMLCanvasElement, opts: MoonSceneOptions): { scene: MoonScene } | { error: string } {
    const ctx = createGlContext(canvas);
    if (!ctx.ok) return { error: ctx.reason };
    try {
      const format = pickHdrFormat(ctx.extensions, opts.forceLdr === true);
      const bodies = new BodyRenderer(ctx.gl, { ldr: format === 'rgba8', tier: opts.tier });
      const post = new PostChain(ctx.gl, format);
      return { scene: new MoonScene(canvas, bodies, post, opts) };
    } catch (err) {
      return { error: `3D view unavailable: ${(err as Error).message}. 2D views remain available.` };
    }
  }

  private readonly quality = new QualityController();
  private readonly loop: RenderLoop;
  private orbit: OrbitState = { ...DEFAULT_ORBIT, distance: 7.5 };
  private anim: { from: OrbitState; to: OrbitState; startMs: number; durMs: number } | null = null;
  private frame: FrameInputs | null = null;
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private readonly cleanup: Array<() => void> = [];

  private constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly bodies: BodyRenderer,
    private readonly post: PostChain,
    private readonly opts: MoonSceneOptions,
  ) {
    this.loop = new RenderLoop({ onFrame: () => this.render() });
    this.bindInput();
    this.animateTo(DEFAULT_ORBIT, INTRO_MS); // slow arrival, nothing snaps (Design_Language)
  }

  loadTextures(baseUrl: string): Promise<void> {
    return this.bodies.loadTextures(baseUrl, () => this.loop.invalidate());
  }

  /** Set from the clock every frame. */
  setFrame(frame: FrameInputs): void {
    this.frame = frame;
    this.loop.invalidate();
  }

  getOrbit(): OrbitState {
    return this.orbit;
  }

  /** Glide the camera over a point on the Moon. */
  flyTo(latDeg: number, lonDegEast: number): void {
    this.animateTo(
      clampOrbit({ latDeg: Math.max(-78, Math.min(78, latDeg)), lonDeg: lonDegEast, distance: Math.min(this.orbit.distance, 2.5) }),
      FLY_MS,
    );
  }

  resetView(): void {
    this.animateTo(DEFAULT_ORBIT, FLY_MS);
  }

  invalidate(): void {
    this.loop.invalidate();
  }

  dispose(): void {
    this.loop.dispose();
    this.cleanup.forEach((fn) => fn());
    this.bodies.dispose();
    this.post.dispose();
  }

  private animateTo(to: OrbitState, durMs: number): void {
    this.anim = { from: this.orbit, to, startMs: performance.now(), durMs };
    this.loop.setContinuous(true);
  }

  private stopAnim(): void {
    if (!this.anim) return;
    this.anim = null;
    this.loop.setContinuous(false);
  }

  private render(): void {
    const { canvas } = this;
    const t0 = performance.now();
    if (this.anim) {
      const k = (t0 - this.anim.startMs) / this.anim.durMs;
      this.orbit = mixOrbit(this.anim.from, this.anim.to, easeOut(k));
      if (k >= 1) {
        this.orbit = this.anim.to;
        this.stopAnim();
      }
    }
    const dpr = this.quality.effectiveDpr(window.devicePixelRatio || 1);
    const w = Math.max(1, Math.floor(canvas.clientWidth * dpr));
    const h = Math.max(1, Math.floor(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    this.post.resize(w, h);
    const cam = orbitCamera(this.orbit);
    this.post.beginScene();
    if (this.frame) this.bodies.draw(cam, this.frame, w, h, ['moon', 'sun']);
    this.post.render({
      exposure: 1,
      bloomStrength: 0.9,
      bloomThreshold: 1.0,
      grain: 0.028,
      timeS: this.frame?.timeS ?? 0,
    });
    if (this.quality.recordFrameMs(performance.now() - t0)) this.loop.invalidate();
    this.opts.onFrame?.(cam, canvas.clientWidth, canvas.clientHeight);
  }

  private bindInput(): void {
    const c = this.canvas;
    const on = <K extends keyof HTMLElementEventMap>(
      type: K,
      fn: (e: HTMLElementEventMap[K]) => void,
      options?: AddEventListenerOptions,
    ) => {
      c.addEventListener(type, fn, options);
      this.cleanup.push(() => c.removeEventListener(type, fn, options));
    };
    const spread = (): number => {
      const [a, b] = [...this.pointers.values()];
      return Math.hypot(a.x - b.x, a.y - b.y);
    };

    on('pointerdown', (e) => {
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      c.setPointerCapture(e.pointerId);
      this.stopAnim();
    });
    on('pointermove', (e) => {
      const prev = this.pointers.get(e.pointerId);
      if (!prev) return;
      const before = this.pointers.size === 2 ? spread() : 0;
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 2) {
        const after = spread();
        if (before > 0 && after > 0) this.zoomBy(before / after);
        return;
      }
      // Degrees per pixel shrink as the camera closes in, so the surface tracks the finger.
      const k = (0.36 * (this.orbit.distance - 1)) / 2.4;
      this.orbit = clampOrbit({
        ...this.orbit,
        lonDeg: this.orbit.lonDeg - (e.clientX - prev.x) * k,
        latDeg: this.orbit.latDeg + (e.clientY - prev.y) * k,
      });
      this.loop.invalidate();
    });
    const release = (e: PointerEvent) => this.pointers.delete(e.pointerId);
    on('pointerup', release);
    on('pointercancel', release);
    on(
      'wheel',
      (e) => {
        e.preventDefault();
        this.stopAnim();
        this.zoomBy(Math.exp(e.deltaY * 0.001));
      },
      { passive: false },
    );

    const onResize = () => this.loop.invalidate();
    const onVisibility = () => this.loop.handleVisibilityChange();
    window.addEventListener('resize', onResize);
    document.addEventListener('visibilitychange', onVisibility);
    this.cleanup.push(() => window.removeEventListener('resize', onResize));
    this.cleanup.push(() => document.removeEventListener('visibilitychange', onVisibility));
  }

  private zoomBy(factor: number): void {
    // Scale the height above the surface, not the distance, so zoom feels even near the Moon.
    this.orbit = clampOrbit({ ...this.orbit, distance: 1 + (this.orbit.distance - 1) * factor });
    this.loop.invalidate();
  }
}
