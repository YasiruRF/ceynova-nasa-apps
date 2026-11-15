import { kmToWorld } from '../scales';
import { createGlContext } from '../context';
import { Inertia } from '../inertia';
import { RenderLoop } from '../loop';
import { cross, dot, length, normalize, scale, sub, type Vec3 } from '../math';
import { PostChain, pickHdrFormat } from '../post/chain';
import { FULLSCREEN_VERT } from '../post/shaders';
import { createProgram, type Program } from '../program';
import { QualityController } from '../quality';
import { BodyRenderer, type Camera, type FrameInputs, type QualityTier } from '../bodies';
import { SITE_FRAG } from '../shaders/site.frag';
import { siteFrame, sitePositionKm, type SiteFrame } from '../../core/geometry';
import type { HorizonProfile, Site } from '../../core/types';

/**
 * First-person site sky view (T4.2, CONTRACTS section 8).
 *
 * Places the camera on the lunar surface at the selected site with up = uSiteUp,
 * azimuth 0 = uSiteNorth, azimuth 90 = uSiteEast. Draws Sun and Earth discs first
 * (scaled by uExag around their direction from the site), then draws the RG16F
 * 720-value horizon silhouette, margin band, hatched no-data band and compass ticks
 * over them so bodies behind terrain are clipped by the exact same profile the
 * numbers use.
 */

const DEG = Math.PI / 180;
export const HORIZON_SAMPLES = 720;

export interface SiteViewState {
  /** Azimuth in degrees clockwise from north (0 = N, 90 = E, 180 = S, 270 = W). */
  yawDeg: number;
  /** Elevation in degrees above the local horizontal plane. */
  pitchDeg: number;
  /** Vertical field of view in degrees. */
  fovDeg: number;
}

/** Neutral default: looking south toward Earth's region of the sky, horizon in the lower third. */
export const DEFAULT_SITE_VIEW: SiteViewState = {
  yawDeg: 180,
  pitchDeg: 12,
  fovDeg: 55,
};

export const MIN_PITCH_DEG = -35;
export const MAX_PITCH_DEG = 85;
export const MIN_FOV_DEG = 20;
export const MAX_FOV_DEG = 85;

export function clampSiteView(v: SiteViewState): SiteViewState {
  return {
    yawDeg: ((v.yawDeg % 360) + 360) % 360,
    pitchDeg: Math.max(MIN_PITCH_DEG, Math.min(MAX_PITCH_DEG, v.pitchDeg)),
    fovDeg: Math.max(MIN_FOV_DEG, Math.min(MAX_FOV_DEG, v.fovDeg)),
  };
}

/**
 * Builds the first-person camera in MOON_ME for a site.
 * `up` stays aligned with `frame.up` (no roll) so the horizon is always level.
 */
export function siteCamera(sitePosWorld: Vec3, frame: SiteFrame, view: SiteViewState): Camera {
  const v = clampSiteView(view);
  const yaw = v.yawDeg * DEG;
  const pitch = v.pitchDeg * DEG;
  const cosP = Math.cos(pitch);
  const sinP = Math.sin(pitch);
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);

  // Horizontal forward = cos(yaw)*north + sin(yaw)*east
  const hFwd: Vec3 = [
    cosY * frame.north[0] + sinY * frame.east[0],
    cosY * frame.north[1] + sinY * frame.east[1],
    cosY * frame.north[2] + sinY * frame.east[2],
  ];
  const forward = normalize([
    cosP * hFwd[0] + sinP * frame.up[0],
    cosP * hFwd[1] + sinP * frame.up[1],
    cosP * hFwd[2] + sinP * frame.up[2],
  ]);
  const right = normalize(cross(forward, frame.up));
  const up = cross(right, forward);

  return {
    pos: [sitePosWorld[0], sitePosWorld[1], sitePosWorld[2]],
    right,
    up,
    forward,
    tanHalfFov: Math.tan((v.fovDeg * DEG) / 2),
  };
}

/**
 * Converts a JS number to IEEE 754 binary16 (half-precision float) bit pattern
 * for WebGL2 RG16F texture uploads.
 */
export function floatToHalf(val: number): number {
  if (Number.isNaN(val)) return 0x7e00;
  if (val === 0) return Object.is(val, -0) ? 0x8000 : 0x0000;
  const sign = val < 0 ? 0x8000 : 0;
  const abs = Math.abs(val);
  if (abs >= 65504) return sign | 0x7c00;
  if (abs < 6.103515625e-5) {
    // Subnormal half-float
    return sign | Math.round(abs / 5.960464477539063e-8);
  }
  const exp = Math.floor(Math.log2(abs));
  const mant = Math.round((abs / Math.pow(2, exp) - 1) * 1024);
  if (mant === 1024) {
    return sign | ((exp + 16) << 10);
  }
  return sign | ((exp + 15) << 10) | mant;
}

/**
 * Packs a 720-value HorizonProfile into an RG16F-compatible Uint16Array
 * (R = elevation in degrees, G = valid 1 or 0).
 * When `profile` is null (geometric tier or not yet loaded), encodes a flat 0 deg horizon.
 */
export function encodeHorizonRG16F(profile: HorizonProfile | null): Uint16Array {
  const out = new Uint16Array(HORIZON_SAMPLES * 2);
  const zeroHalf = floatToHalf(0);
  const oneHalf = floatToHalf(1);

  if (!profile) {
    for (let i = 0; i < HORIZON_SAMPLES; i++) {
      out[i * 2] = zeroHalf;
      out[i * 2 + 1] = oneHalf;
    }
    return out;
  }

  const n = Math.min(profile.n, HORIZON_SAMPLES);
  for (let i = 0; i < HORIZON_SAMPLES; i++) {
    if (i < n) {
      const valid = profile.valid[i] ? 1 : 0;
      const el = valid ? profile.elevationDeg[i] : 0;
      out[i * 2] = floatToHalf(el);
      out[i * 2 + 1] = valid ? oneHalf : zeroHalf;
    } else {
      out[i * 2] = zeroHalf;
      out[i * 2 + 1] = zeroHalf;
    }
  }
  return out;
}

/**
 * Scales Sun and Earth distances relative to the site by `1 / exag` so their
 * angular radii grow by `uExag` while keeping their exact topocentric directions.
 */
export function exaggeratedInputs(inputs: FrameInputs, sitePosKm: Vec3, exag: number): FrameInputs {
  if (exag <= 1) return inputs;

  const sunKm: Vec3 = [
    inputs.sunDir[0] * inputs.sunDistKm,
    inputs.sunDir[1] * inputs.sunDistKm,
    inputs.sunDir[2] * inputs.sunDistKm,
  ];
  const relSun = sub(sunKm, sitePosKm);
  const newSunKm: Vec3 = [
    sitePosKm[0] + relSun[0] / exag,
    sitePosKm[1] + relSun[1] / exag,
    sitePosKm[2] + relSun[2] / exag,
  ];
  const newSunDistKm = length(newSunKm) || 1;
  const newSunDir = scale(newSunKm, 1 / newSunDistKm);

  const relEarth = sub(inputs.earthPosKm, sitePosKm);
  const newEarthPosKm: Vec3 = [
    sitePosKm[0] + relEarth[0] / exag,
    sitePosKm[1] + relEarth[1] / exag,
    sitePosKm[2] + relEarth[2] / exag,
  ];

  return {
    ...inputs,
    sunDir: newSunDir,
    sunDistKm: newSunDistKm,
    earthPosKm: newEarthPosKm,
  };
}

export interface CompassLabelPlacement {
  label: string;
  azDeg: number;
  /** Position as a fraction of the canvas (0..1), x right, y down. */
  x: number;
  y: number;
  visible: boolean;
}

const COMPASS_POINTS: ReadonlyArray<{ label: string; azDeg: number }> = [
  { label: 'N', azDeg: 0 },
  { label: 'NE', azDeg: 45 },
  { label: 'E', azDeg: 90 },
  { label: 'SE', azDeg: 135 },
  { label: 'S', azDeg: 180 },
  { label: 'SW', azDeg: 225 },
  { label: 'W', azDeg: 270 },
  { label: 'NW', azDeg: 315 },
];

/**
 * Projects a sky direction (azimuth clockwise from north, elevation above the local
 * horizontal plane) to screen fractions. `visible` is false when behind the camera.
 */
export function projectSky(
  frame: SiteFrame,
  cam: Camera,
  aspect: number,
  azDeg: number,
  elDeg: number,
): { x: number; y: number; visible: boolean } {
  const az = azDeg * DEG;
  const el = elDeg * DEG;
  const cosE = Math.cos(el);
  const sinE = Math.sin(el);
  const cosA = Math.cos(az);
  const sinA = Math.sin(az);
  const dir: Vec3 = [
    cosE * (cosA * frame.north[0] + sinA * frame.east[0]) + sinE * frame.up[0],
    cosE * (cosA * frame.north[1] + sinA * frame.east[1]) + sinE * frame.up[1],
    cosE * (cosA * frame.north[2] + sinA * frame.east[2]) + sinE * frame.up[2],
  ];
  const z = dot(dir, cam.forward);
  if (z <= 0.01) return { x: 0, y: 0, visible: false };
  const nx = dot(dir, cam.right) / (z * cam.tanHalfFov * aspect);
  const ny = dot(dir, cam.up) / (z * cam.tanHalfFov);
  return { x: (nx + 1) / 2, y: (1 - ny) / 2, visible: Math.abs(nx) <= 3 && Math.abs(ny) <= 3 };
}

/**
 * Projects cardinal and intercardinal compass directions on the 0 deg horizontal
 * plane to screen fractions for DOM HUD labels (CONTRACTS section 8).
 */
export function placeCompassLabels(
  frame: SiteFrame,
  cam: Camera,
  aspect: number,
): CompassLabelPlacement[] {
  return COMPASS_POINTS.map(({ label, azDeg }) => {
    const az = azDeg * DEG;
    const cosA = Math.cos(az);
    const sinA = Math.sin(az);
    const dir: Vec3 = [
      cosA * frame.north[0] + sinA * frame.east[0],
      cosA * frame.north[1] + sinA * frame.east[1],
      cosA * frame.north[2] + sinA * frame.east[2],
    ];
    const z = dot(dir, cam.forward);
    if (z <= 0.01) {
      return { label, azDeg, x: 0, y: 0, visible: false };
    }
    const nx = dot(dir, cam.right) / (z * cam.tanHalfFov * aspect);
    const ny = dot(dir, cam.up) / (z * cam.tanHalfFov);
    const visible = Math.abs(nx) <= 1.05 && Math.abs(ny) <= 1.05;
    return {
      label,
      azDeg,
      x: (nx + 1) / 2,
      y: (1 - ny) / 2,
      visible,
    };
  });
}

export interface SiteSceneOptions {
  tier: QualityTier;
  forceLdr?: boolean;
  onFrame?: (cam: Camera, cssWidth: number, cssHeight: number) => void;
}

/** Owns the WebGL2 state for the first-person site sky view. */
export class SiteScene {
  static create(canvas: HTMLCanvasElement, opts: SiteSceneOptions): { scene: SiteScene } | { error: string } {
    const ctx = createGlContext(canvas);
    if (!ctx.ok) return { error: ctx.reason };
    try {
      const format = pickHdrFormat(ctx.extensions, opts.forceLdr === true);
      const bodies = new BodyRenderer(ctx.gl, { ldr: format === 'rgba8', tier: opts.tier });
      const post = new PostChain(ctx.gl, format);
      const siteProgram = createProgram(ctx.gl, FULLSCREEN_VERT, SITE_FRAG, format === 'rgba8' ? ['LDR'] : []);
      const horizonTex = createHorizonTexture(ctx.gl);
      return { scene: new SiteScene(ctx.gl, canvas, bodies, post, siteProgram, horizonTex, opts) };
    } catch (err) {
      return { error: `3D view unavailable: ${(err as Error).message}. 2D views remain available.` };
    }
  }

  private readonly quality = new QualityController();
  private readonly loop: RenderLoop;
  private view: SiteViewState = { ...DEFAULT_SITE_VIEW };
  private site: Pick<Site, 'latDeg' | 'lonDegEast' | 'tier'> = {
    latDeg: -89.68,
    lonDegEast: -162.84,
    tier: 'geometric',
  };
  private observerAltitudeM = 2;
  private frameSpec = siteFrame(this.site.latDeg, this.site.lonDegEast);
  private sitePosKm = sitePositionKm(this.site.latDeg, this.site.lonDegEast, this.observerAltitudeM);
  private profile: HorizonProfile | null = null;
  private frame: FrameInputs | null = null;
  private exag = 1;
  private marginDeg = 0.5;
  private landerOn = true;
  private observerHeightM = 2;
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private readonly cleanup: Array<() => void> = [];
  private readonly inertia = new Inertia((dx, dy) => this.panBy(dx, dy), undefined, {
    tauMs: 480,
    stopSpeed: 0.002,
  });

  private constructor(
    private readonly gl: WebGL2RenderingContext,
    private readonly canvas: HTMLCanvasElement,
    private readonly bodies: BodyRenderer,
    private readonly post: PostChain,
    private readonly siteProgram: Program,
    private readonly horizonTex: WebGLTexture,
    private readonly opts: SiteSceneOptions,
  ) {
    this.uploadHorizon(null);
    this.loop = new RenderLoop({ onFrame: () => this.render() });
    this.bindInput();
  }

  loadTextures(baseUrl: string): Promise<void> {
    return this.bodies.loadTextures(baseUrl, () => this.loop.invalidate());
  }

  /** The caller resolves TOTAL altitude above the reference sphere in core/observer. */
  setSite(site: Pick<Site, 'latDeg' | 'lonDegEast' | 'tier'>, observerAltitudeM = 2): void {
    this.site = site;
    this.observerAltitudeM = observerAltitudeM;
    this.frameSpec = siteFrame(site.latDeg, site.lonDegEast);
    this.sitePosKm = sitePositionKm(site.latDeg, site.lonDegEast, observerAltitudeM);
    this.loop.invalidate();
  }

  setHorizon(profile: HorizonProfile | null): void {
    this.profile = profile;
    // Skyline metadata is ground-relative. Preserve the total altitude supplied by setSite().
    this.uploadHorizon(profile);
    this.loop.invalidate();
  }

  /** True when the current view is showing a flat geometric horizon rather than terrain data. */
  isGeometric(): boolean {
    return this.profile === null || this.profile.resolutionM === null || this.site.tier === 'geometric';
  }

  setFrame(frame: FrameInputs): void {
    this.frame = frame;
    this.loop.invalidate();
  }

  setExag(exag: number): void {
    this.exag = Math.max(1, exag);
    this.loop.invalidate();
  }

  setMarginDeg(marginDeg: number): void {
    this.marginDeg = Math.max(0, marginDeg);
    this.loop.invalidate();
  }

  /** Shows or hides the illustrative lander; `observerHeightM` is the eye height above the ground. */
  setLander(on: boolean, observerHeightM = this.observerHeightM): void {
    this.landerOn = on;
    this.observerHeightM = observerHeightM;
    this.loop.invalidate();
  }

  getView(): SiteViewState {
    return this.view;
  }

  setView(view: Partial<SiteViewState>): void {
    this.view = clampSiteView({ ...this.view, ...view });
    this.loop.invalidate();
  }

  resetView(): void {
    this.inertia.cancel();
    this.view = { ...DEFAULT_SITE_VIEW };
    this.loop.invalidate();
  }

  invalidate(): void {
    this.loop.invalidate();
  }

  dispose(): void {
    this.inertia.cancel();
    this.loop.dispose();
    this.cleanup.forEach((fn) => fn());
    this.gl.deleteTexture(this.horizonTex);
    this.gl.deleteProgram(this.siteProgram.handle);
    this.bodies.dispose();
    this.post.dispose();
  }

  private uploadHorizon(profile: HorizonProfile | null): void {
    const gl = this.gl;
    const data = encodeHorizonRG16F(profile);
    gl.bindTexture(gl.TEXTURE_2D, this.horizonTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, HORIZON_SAMPLES, 1, gl.RG, gl.HALF_FLOAT, data);
  }

  private render(): void {
    const { canvas } = this;
    const t0 = performance.now();
    const cssW = canvas.clientWidth || 1;
    const cssH = canvas.clientHeight || 1;
    const dpr = this.quality.effectiveDpr(window.devicePixelRatio || 1);
    const w = Math.max(1, Math.floor(cssW * dpr));
    const h = Math.max(1, Math.floor(cssH * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }

    const sitePosWorld: Vec3 = [
      kmToWorld(this.sitePosKm[0]),
      kmToWorld(this.sitePosKm[1]),
      kmToWorld(this.sitePosKm[2]),
    ];
    const cam = siteCamera(sitePosWorld, this.frameSpec, this.view);
    const scaledFrame = this.frame ? exaggeratedInputs(this.frame, this.sitePosKm, this.exag) : null;

    this.post.resize(w, h);
    this.post.beginScene();
    if (scaledFrame) this.bodies.draw(cam, scaledFrame, w, h, ['sun', 'earth']);
    this.drawHorizonOverlay(cam, w, h);
    this.post.render({
      exposure: 1,
      bloomStrength: 0.9,
      bloomThreshold: 1.0,
      grain: 0.028,
      timeS: this.frame?.timeS ?? 0,
    });

    if (this.quality.recordFrameMs(performance.now() - t0)) this.loop.invalidate();
    this.opts.onFrame?.(cam, cssW, cssH);
  }

  private drawHorizonOverlay(cam: Camera, width: number, height: number): void {
    const gl = this.gl;
    const p = this.siteProgram;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.DEPTH_TEST);

    gl.useProgram(p.handle);
    gl.uniform2f(p.loc('uResolution'), width, height);
    gl.uniformMatrix3fv(p.loc('uCamBasis'), false, [...cam.right, ...cam.up, ...cam.forward]);
    gl.uniform1f(p.loc('uTanHalfFov'), cam.tanHalfFov);
    gl.uniform3f(p.loc('uSiteUp'), this.frameSpec.up[0], this.frameSpec.up[1], this.frameSpec.up[2]);
    gl.uniform3f(p.loc('uSiteEast'), this.frameSpec.east[0], this.frameSpec.east[1], this.frameSpec.east[2]);
    gl.uniform3f(p.loc('uSiteNorth'), this.frameSpec.north[0], this.frameSpec.north[1], this.frameSpec.north[2]);
    const sunDir = this.frame?.sunDir ?? [1, 0, 0];
    const earthPosKm = this.frame?.earthPosKm ?? [384400, 0, 0];
    gl.uniform3f(p.loc('uSunDir'), sunDir[0], sunDir[1], sunDir[2]);
    gl.uniform3f(p.loc('uEarthPosKm'), earthPosKm[0], earthPosKm[1], earthPosKm[2]);
    gl.uniform1f(p.loc('uMarginDeg'), this.marginDeg);
    gl.uniform1f(p.loc('uTimeS'), this.frame?.timeS ?? 0);
    gl.uniform1f(p.loc('uLanderOn'), this.landerOn ? 1 : 0);
    gl.uniform1f(p.loc('uObsHeightM'), this.observerHeightM);

    const tex = this.bodies.getTextures();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.horizonTex);
    gl.uniform1i(p.loc('uHorizon'), 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, tex.moonColor);
    gl.uniform1i(p.loc('uAlbedo'), 1);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, tex.moonSlope);
    gl.uniform1i(p.loc('uSlope'), 2);

    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.activeTexture(gl.TEXTURE0);
    gl.disable(gl.BLEND);
  }

  /** Pans the look direction by a pixel drag delta (also used by the momentum glide). */
  private panBy(dx: number, dy: number): void {
    const scaleDeg = this.view.fovDeg / Math.max(this.canvas.clientHeight || 400, 200);
    this.view = clampSiteView({
      ...this.view,
      yawDeg: this.view.yawDeg - dx * scaleDeg,
      pitchDeg: this.view.pitchDeg + dy * scaleDeg,
    });
    this.loop.invalidate();
  }

  private bindInput(): void {
    const el = this.canvas;
    const on = <K extends keyof HTMLElementEventMap>(
      type: K,
      fn: (e: HTMLElementEventMap[K]) => void,
      options?: AddEventListenerOptions,
    ) => {
      el.addEventListener(type, fn, options);
      this.cleanup.push(() => el.removeEventListener(type, fn, options));
    };

    let pinchDist = 0;
    on('pointerdown', (e) => {
      el.setPointerCapture(e.pointerId);
      this.inertia.cancel();
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
      }
    });
    on('pointermove', (e) => {
      const prev = this.pointers.get(e.pointerId);
      if (!prev) return;
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (this.pointers.size === 1) {
        this.inertia.track(dx, dy, performance.now());
        this.panBy(dx, dy);
      } else if (this.pointers.size === 2 && pinchDist > 0) {
        const [a, b] = [...this.pointers.values()];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        const delta = pinchDist - dist;
        pinchDist = dist;
        this.view = clampSiteView({ ...this.view, fovDeg: this.view.fovDeg + delta * 0.12 });
        this.loop.invalidate();
      }
    });
    const up = (e: PointerEvent) => {
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) pinchDist = 0;
      if (this.pointers.size === 0) this.inertia.release(performance.now());
    };
    on('pointerup', up);
    on('pointercancel', up);
    on(
      'wheel',
      (e) => {
        e.preventDefault();
        this.view = clampSiteView({ ...this.view, fovDeg: this.view.fovDeg + e.deltaY * 0.04 });
        this.loop.invalidate();
      },
      { passive: false },
    );
  }
}

function createHorizonTexture(gl: WebGL2RenderingContext): WebGLTexture {
  const tex = gl.createTexture();
  if (!tex) throw new Error('could not create horizon texture');
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, HORIZON_SAMPLES, 1, 0, gl.RG, gl.HALF_FLOAT, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return tex;
}
