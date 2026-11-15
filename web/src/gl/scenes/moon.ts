import type { EphemerisSample, Site } from '../../core/types';
import { siteFrame } from '../../core/geometry';
import { BodyRenderer, lookAt, type Camera, type FrameInputs, type QualityTier } from '../bodies';
import { createGlContext } from '../context';
import { Inertia } from '../inertia';
import { RenderLoop } from '../loop';
import { cross, dot, normalize, sub, type Vec3 } from '../math';
import { PostChain, pickHdrFormat } from '../post/chain';
import { QualityController } from '../quality';
import { DEFAULT_SITE_VIEW, siteCamera } from './site';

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
/** System scale (T4.4): camera distance and zoom-out cap, with bodies scaled 6x for visibility. */
export const SYSTEM_DISTANCE = 520;
export const SYSTEM_MAX_DISTANCE = 620;
export const SYSTEM_BODY_SCALE = 6;
export const SYSTEM_VIEW: { lonDeg: number; latDeg: number } = { lonDeg: 80, latDeg: 20 };
const MAX_LAT = 85;

/**
 * Where to put the camera for the system view: looking down on the plane that holds the Moon, Earth and
 * the Sun, with lunar north up, so both Earth and the Sun are in frame. When Earth and the Sun are in
 * line (full or new Moon) that plane is undefined, so the camera looks from above 60 degrees north.
 */
export function systemViewpoint(earthDir: Vec3, sunDir: Vec3): { lonDeg: number; latDeg: number } {
  let n = cross(normalize(earthDir), normalize(sunDir));
  if (Math.hypot(n[0], n[1], n[2]) < 0.2) return { lonDeg: SYSTEM_VIEW.lonDeg, latDeg: 60 };
  n = normalize(n);
  if (n[2] < 0) n = [-n[0], -n[1], -n[2]];
  const ll = latLonFromUnit(n);
  return { lonDeg: ll.lonDegEast, latDeg: Math.min(ll.latDeg, 70) };
}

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

export function clampOrbit(o: OrbitState, maxDistance = MAX_DISTANCE): OrbitState {
  return {
    lonDeg: ((((o.lonDeg + 180) % 360) + 360) % 360) - 180,
    latDeg: Math.max(-MAX_LAT, Math.min(MAX_LAT, o.latDeg)),
    distance: Math.max(MIN_DISTANCE, Math.min(maxDistance, o.distance)),
  };
}

/** `focus` is the point the camera looks at, the Moon's centre unless the system view centres on the Moon and Earth. */
export function orbitCamera(o: OrbitState, focus: Vec3 = [0, 0, 0]): Camera {
  const dir = unitFromLatLon(o.latDeg, o.lonDeg);
  const eye: Vec3 = [focus[0] + dir[0] * o.distance, focus[1] + dir[1] * o.distance, focus[2] + dir[2] * o.distance];
  return lookAt(eye, focus, [0, 0, 1], TAN_HALF_FOV);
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

function mixVec3(a: Vec3, b: Vec3, k: number): Vec3 {
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Continuous descent camera from `orbit` down to the lunar surface at (latDeg, lonDegEast),
 * pitching up from looking down at the Moon to looking out over the local horizon.
 */
export function descentCamera(
  orbit: OrbitState,
  latDeg: number,
  lonDegEast: number,
  k: number,
  yawDeg = DEFAULT_SITE_VIEW.yawDeg,
  pitchDeg = DEFAULT_SITE_VIEW.pitchDeg,
): Camera {
  const moveK = easeOut(Math.min(1, k * 1.15));
  const cur = mixOrbit(orbit, { latDeg, lonDeg: lonDegEast, distance: 1.003 }, moveK);
  const posDir = unitFromLatLon(cur.latDeg, cur.lonDeg);
  const pos: Vec3 = [posDir[0] * cur.distance, posDir[1] * cur.distance, posDir[2] * cur.distance];

  const downCam = orbitCamera(cur);
  const targetCam = siteCamera(pos, siteFrame(latDeg, lonDegEast), {
    yawDeg,
    pitchDeg,
    fovDeg: DEFAULT_SITE_VIEW.fovDeg,
  });

  const pitchBlend = smoothstep(0.4, 1.0, k);
  const forward = normalize(mixVec3(downCam.forward, targetCam.forward, pitchBlend));
  const upHint = normalize(mixVec3(downCam.up, targetCam.up, pitchBlend));
  const right = normalize(cross(forward, upHint));
  const up = cross(right, forward);
  return {
    pos,
    right,
    up,
    forward,
    tanHalfFov: downCam.tanHalfFov + (targetCam.tanHalfFov - downCam.tanHalfFov) * pitchBlend,
  };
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

/**
 * Casts a ray from `cam` through normalised screen coordinates `nx` (-1..1 right), `ny` (-1..1 up)
 * onto the unit Moon sphere at the origin. Returns the surface lat/lon or null on a miss.
 */
export function raycastMoon(
  cam: Camera,
  nx: number,
  ny: number,
  aspect: number,
): { latDeg: number; lonDegEast: number; point: Vec3 } | null {
  const dir = normalize([
    cam.forward[0] + cam.right[0] * (nx * cam.tanHalfFov * aspect) + cam.up[0] * (ny * cam.tanHalfFov),
    cam.forward[1] + cam.right[1] * (nx * cam.tanHalfFov * aspect) + cam.up[1] * (ny * cam.tanHalfFov),
    cam.forward[2] + cam.right[2] * (nx * cam.tanHalfFov * aspect) + cam.up[2] * (ny * cam.tanHalfFov),
  ]);
  const b = dot(cam.pos, dir);
  const c = dot(cam.pos, cam.pos) - 1;
  const disc = b * b - c;
  if (disc < 0) return null;
  const t = -b - Math.sqrt(disc);
  if (t <= 0) return null;
  const point: Vec3 = [cam.pos[0] + dir[0] * t, cam.pos[1] + dir[1] * t, cam.pos[2] + dir[2] * t];
  const { latDeg, lonDegEast } = latLonFromUnit(point);
  return { latDeg, lonDegEast, point };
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
  private descent: {
    fromOrbit: OrbitState;
    latDeg: number;
    lonDegEast: number;
    startMs: number;
    durMs: number;
    reverse: boolean;
    onDone?: () => void;
  } | null = null;
  private frame: FrameInputs | null = null;
  private lastCam: Camera | null = null;
  /** 0 is the Moon-scale view, 1 the true-scale system view; the camera path blends between them. */
  private systemMix = 0;
  private mixTarget: 0 | 1 = 0;
  private mixAnim: { from: number; to: number; startMs: number; durMs: number } | null = null;
  private maxDistance = MAX_DISTANCE;
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private readonly inertia = new Inertia((dx, dy) => this.panBy(dx, dy));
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

  /** 0 at Moon scale, 1 at system scale, between while the camera travels. */
  getSystemMix(): number {
    return this.systemMix;
  }

  /** Surface coordinates under a viewport client position, or null when off the Moon. */
  raycastAt(clientX: number, clientY: number): { latDeg: number; lonDegEast: number } | null {
    if (!this.lastCam) return null;
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = 1 - ((clientY - rect.top) / rect.height) * 2;
    const hit = raycastMoon(this.lastCam, nx, ny, rect.width / rect.height);
    return hit ? { latDeg: hit.latDeg, lonDegEast: hit.lonDegEast } : null;
  }

  /**
   * One continuous camera path between the Moon and the system view: the camera dollies out, at true scale,
   * until the Moon and Earth are both in frame. Nothing moves except the camera, so the lighting never jumps.
   */
  setScale(scale: 'moon' | 'system', durMs = 2000): void {
    const to = scale === 'system' ? 1 : 0;
    if (to === this.mixTarget) return;
    this.mixTarget = to;
    this.descent = null;
    this.mixAnim = { from: this.systemMix, to, startMs: performance.now(), durMs };
    if (to === 1) {
      this.maxDistance = SYSTEM_MAX_DISTANCE;
      const view = this.frame ? systemViewpoint(this.frame.earthPosKm, this.frame.sunDir) : SYSTEM_VIEW;
      this.animateTo({ ...view, distance: SYSTEM_DISTANCE }, durMs);
    } else {
      this.animateTo(clampOrbit({ ...this.orbit, distance: 7.5 }), durMs);
    }
    this.loop.setContinuous(true);
  }

  /** Glide the camera over a point on the Moon. */
  flyTo(latDeg: number, lonDegEast: number): void {
    this.descent = null;
    this.animateTo(
      clampOrbit({ latDeg: Math.max(-78, Math.min(78, latDeg)), lonDeg: lonDegEast, distance: Math.min(this.orbit.distance, 2.5) }),
      FLY_MS,
    );
  }

  /** Zoom down to the site and pitch up toward the horizon before entering Site Sky view. */
  descendTo(latDeg: number, lonDegEast: number, onDone: () => void, durMs = 1350): void {
    this.stopAnim();
    this.descent = {
      fromOrbit: { ...this.orbit },
      latDeg,
      lonDegEast,
      startMs: performance.now(),
      durMs,
      reverse: false,
      onDone,
    };
    this.loop.setContinuous(true);
  }

  /** Pull back up from the site surface into Moon-scale orbit. */
  ascendFrom(latDeg: number, lonDegEast: number, durMs = 1100): void {
    this.stopAnim();
    const toOrbit = clampOrbit({
      latDeg: Math.max(-78, Math.min(78, latDeg)),
      lonDeg: lonDegEast,
      distance: 2.5,
    });
    this.orbit = toOrbit;
    this.descent = {
      fromOrbit: toOrbit,
      latDeg,
      lonDegEast,
      startMs: performance.now(),
      durMs,
      reverse: true,
    };
    this.loop.setContinuous(true);
  }

  resetView(): void {
    this.descent = null;
    this.animateTo(DEFAULT_ORBIT, FLY_MS);
  }

  invalidate(): void {
    this.loop.invalidate();
  }

  dispose(): void {
    this.inertia.cancel();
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
    if (!this.mixAnim) this.loop.setContinuous(false);
  }

  private render(): void {
    const { canvas } = this;
    const t0 = performance.now();
    let cam: Camera;
    if (this.descent) {
      const rawK = Math.min(1, Math.max(0, (t0 - this.descent.startMs) / this.descent.durMs));
      const k = this.descent.reverse ? 1 - rawK : rawK;
      cam = descentCamera(this.descent.fromOrbit, this.descent.latDeg, this.descent.lonDegEast, k);
      if (rawK >= 1) {
        const done = this.descent.onDone;
        this.descent = null;
        this.loop.setContinuous(false);
        done?.();
      }
    } else {
      if (this.anim) {
        const k = (t0 - this.anim.startMs) / this.anim.durMs;
        this.orbit = mixOrbit(this.anim.from, this.anim.to, easeOut(k));
        if (k >= 1) {
          this.orbit = this.anim.to;
          this.stopAnim();
        }
      }
      // In the system view the camera looks at the midpoint between the Moon and Earth, so both are in frame.
      const e = this.frame?.earthPosKm ?? [0, 0, 0];
      const half = (this.systemMix * 0.5) / 1737.4;
      cam = orbitCamera(this.orbit, [e[0] * half, e[1] * half, e[2] * half]);
    }
    if (this.mixAnim) {
      const m = this.mixAnim;
      const k = Math.min(1, (t0 - m.startMs) / m.durMs);
      this.systemMix = m.from + (m.to - m.from) * smoothstep(0, 1, k);
      if (k >= 1) {
        this.systemMix = m.to;
        this.mixAnim = null;
        if (m.to === 0) this.maxDistance = MAX_DISTANCE;
        if (!this.anim && !this.descent) this.loop.setContinuous(false);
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
    this.post.beginScene();
    if (this.frame) {
      // Earth is drawn only once the camera starts to leave the Moon; at Moon scale it is a speck far away.
      // In system view, Moon and Earth radii scale up smoothly to 6x so both are clearly legible.
      const bodyScale = 1 + (SYSTEM_BODY_SCALE - 1) * this.systemMix;
      this.bodies.draw(
        cam,
        this.frame,
        w,
        h,
        this.systemMix > 0 ? ['moon', 'earth', 'sun'] : ['moon', 'sun'],
        bodyScale,
      );
    }
    this.post.render({
      exposure: 1,
      bloomStrength: 0.9,
      bloomThreshold: 1.0,
      grain: 0.028,
      timeS: this.frame?.timeS ?? 0,
    });
    if (this.quality.recordFrameMs(performance.now() - t0)) this.loop.invalidate();
    this.lastCam = cam;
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
      this.inertia.cancel();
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
      this.inertia.track(e.clientX - prev.x, e.clientY - prev.y, performance.now());
      this.panBy(e.clientX - prev.x, e.clientY - prev.y);
    });
    const release = (e: PointerEvent) => {
      this.pointers.delete(e.pointerId);
      if (this.pointers.size === 0) this.inertia.release(performance.now());
    };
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

  /** Pans the orbit by a pixel drag delta (also used by the momentum glide). */
  private panBy(dx: number, dy: number): void {
    // Degrees per pixel shrink as the camera closes in, so the surface tracks the finger.
    const k = Math.min(0.5, (0.36 * (this.orbit.distance - 1)) / 2.4);
    this.orbit = this.clamp({
      ...this.orbit,
      lonDeg: this.orbit.lonDeg - dx * k,
      latDeg: this.orbit.latDeg + dy * k,
    });
    this.loop.invalidate();
  }

  private clamp(o: OrbitState): OrbitState {
    return clampOrbit(o, this.maxDistance);
  }

  private zoomBy(factor: number): void {
    // Scale the height above the surface, not the distance, so zoom feels even near the Moon.
    this.orbit = this.clamp({ ...this.orbit, distance: 1 + (this.orbit.distance - 1) * factor });
    this.loop.invalidate();
  }
}
