import { createProgram, type Program } from './program';
import { cross, dot, length, scale, sub, type Vec3 } from './math';
import {
  EARTH_RADIUS,
  MOON_RADIUS,
  SUN_RADIUS,
  SYSTEM_EARTH_DISTANCE,
  SYSTEM_SUN_DISTANCE,
  SYSTEM_SUN_RADIUS,
  kmToWorld,
} from './scales';
import { QUAD_VERT } from './shaders/chunks';
import { EARTH_FRAG } from './shaders/earth.frag';
import { MOON_FRAG } from './shaders/moon.frag';
import { SUN_FRAG } from './shaders/sun.frag';
import { loadTexture, placeholderTexture } from './texture';

/** Camera in MOON_ME, world units are Moon radii. right, up and forward are unit and orthogonal. */
export interface Camera {
  pos: Vec3;
  right: Vec3;
  up: Vec3;
  forward: Vec3;
  tanHalfFov: number;
}

/** What the scene needs each frame. The first three fields are the contract values. */
export interface FrameInputs {
  /** unit vector Moon to Sun, MOON_ME (contract uSunDir) */
  sunDir: Vec3;
  /** Moon to Earth, km, MOON_ME (contract uEarthPosKm) */
  earthPosKm: Vec3;
  /** Moon to Sun distance, km */
  sunDistKm: number;
  /** MOON_ME direction to Earth-fixed direction, column-major 3x3 */
  earthRot: number[];
  /** seconds, ambient animation only (contract uTimeS) */
  timeS: number;
}

export type BodyKind = 'moon' | 'earth' | 'sun';
export type QualityTier = 'high' | 'low';

export interface Body {
  kind: BodyKind;
  /** centre, world units */
  pos: Vec3;
  radius: number;
  /** radius of everything the shader draws (atmosphere, corona), world units */
  boundRadius: number;
}

/**
 * World positions and sizes of the three bodies. The Moon is the origin of MOON_ME.
 * `systemMix` blends from true scale (0) to the not-to-scale system layout (1): distances and radii are
 * blended on a log scale and every direction is left exactly as the ephemeris gives it, so the Sun's
 * direction cannot jump during the camera path (gl/CLAUDE.md rule 12).
 */
export function placeBodies(inputs: FrameInputs, systemMix = 0): Body[] {
  const truth = placeTrueBodies(inputs);
  const k = Math.min(1, Math.max(0, systemMix));
  if (k === 0) return truth;
  const unit = (v: Vec3): Vec3 => {
    const l = length(v);
    return l > 0 ? scale(v, 1 / l) : [1, 0, 0];
  };
  const blend = (a: number, b: number): number => Math.exp(Math.log(a) + (Math.log(b) - Math.log(a)) * k);
  const [moon, earth, sun] = truth;
  const earthDir = unit(earth.pos);
  const sunDir = unit(inputs.sunDir);
  const earthRadius = blend(earth.radius, EARTH_RADIUS);
  const sunRadius = blend(sun.radius, SYSTEM_SUN_RADIUS);
  return [
    moon,
    {
      ...earth,
      pos: scale(earthDir, blend(length(earth.pos), SYSTEM_EARTH_DISTANCE)),
      radius: earthRadius,
      boundRadius: earthRadius * 1.0165,
    },
    { ...sun, pos: scale(sunDir, blend(length(sun.pos), SYSTEM_SUN_DISTANCE)), radius: sunRadius, boundRadius: sunRadius * 6 },
  ];
}

function placeTrueBodies(inputs: FrameInputs): Body[] {
  return [
    { kind: 'moon', pos: [0, 0, 0], radius: MOON_RADIUS, boundRadius: MOON_RADIUS },
    {
      kind: 'earth',
      pos: scale(inputs.earthPosKm, kmToWorld(1)),
      radius: EARTH_RADIUS,
      boundRadius: EARTH_RADIUS * 1.0165, // atmosphere top (1.0157) plus a little slack
    },
    {
      kind: 'sun',
      pos: scale(inputs.sunDir, kmToWorld(inputs.sunDistKm)),
      radius: SUN_RADIUS,
      boundRadius: SUN_RADIUS * 6, // corona reach in sun.frag.ts
    },
  ];
}

/** Farthest first, so nearer bodies are drawn over farther ones. */
export function drawOrder(bodies: Body[], camPos: Vec3): Body[] {
  return [...bodies].sort((a, b) => length(sub(b.pos, camPos)) - length(sub(a.pos, camPos)));
}

/**
 * Screen rectangle (clip coordinates: x0, y0, x1, y1) that contains a sphere, or null when
 * the sphere is entirely off screen. `rel` is the sphere centre minus the camera position.
 * The bound is exact on each axis: it uses the two planes through the camera that touch
 * the sphere and contain the other screen axis.
 */
export function bodyRect(
  rel: Vec3,
  boundRadius: number,
  cam: Camera,
  aspect: number,
  margin = 0.01,
): [number, number, number, number] | null {
  const z = dot(rel, cam.forward);
  const span = (c: number, tanHalf: number): [number, number] | null => {
    const dist = Math.hypot(c, z);
    if (dist <= boundRadius) return [-1, 1]; // camera is inside the bound on this axis
    const mid = Math.atan2(c, z);
    const half = Math.asin(boundRadius / dist);
    const limit = Math.PI / 2 - 1e-4;
    const lo = mid - half;
    const hi = mid + half;
    if (hi <= -limit || lo >= limit) return null; // behind the camera
    const a = lo <= -limit ? -1 : Math.tan(lo) / tanHalf - margin;
    const b = hi >= limit ? 1 : Math.tan(hi) / tanHalf + margin;
    if (a >= 1 || b <= -1) return null;
    return [Math.max(a, -1), Math.min(b, 1)];
  };
  const xs = span(dot(rel, cam.right), cam.tanHalfFov * aspect);
  const ys = span(dot(rel, cam.up), cam.tanHalfFov);
  if (!xs || !ys) return null;
  return [xs[0], ys[0], xs[1], ys[1]];
}

/** Shader settings for each quality tier (web/src/gl/CLAUDE.md rule 8). */
export function tierDefines(tier: QualityTier): string[] {
  return tier === 'high'
    ? ['FBM_OCTAVES 5', 'VIEW_STEPS 14', 'LIGHT_STEPS 4', 'CLOUD_WARP']
    : ['FBM_OCTAVES 4', 'VIEW_STEPS 8', 'LIGHT_STEPS 3'];
}

export interface BodyTextures {
  moonColor: WebGLTexture;
  moonSlope: WebGLTexture;
  earthDay: WebGLTexture;
  earthNight: WebGLTexture;
}

/** Texture files in web/public/textures (built by tools/build_textures.py). */
export const TEXTURE_URLS = {
  moonColor: 'textures/moon_color_4k.jpg',
  moonSlope: 'textures/moon_slope_4k.jpg',
  earthDay: 'textures/earth_day_4k.jpg',
  earthNight: 'textures/earth_night_2k.jpg',
} as const;

/** Draws the Moon, Earth and Sun as ray-traced spheres into the current framebuffer. */
export class BodyRenderer {
  private readonly gl: WebGL2RenderingContext;
  private readonly programs: Record<BodyKind, Program>;
  private readonly textures: BodyTextures;

  constructor(gl: WebGL2RenderingContext, opts: { ldr: boolean; tier: QualityTier }) {
    this.gl = gl;
    const defines = [...tierDefines(opts.tier), ...(opts.ldr ? ['LDR'] : [])];
    this.programs = {
      moon: createProgram(gl, QUAD_VERT, MOON_FRAG, defines),
      earth: createProgram(gl, QUAD_VERT, EARTH_FRAG, defines),
      sun: createProgram(gl, QUAD_VERT, SUN_FRAG, defines),
    };
    this.textures = {
      moonColor: placeholderTexture(gl, [120, 120, 120, 255], { srgb: true }),
      moonSlope: placeholderTexture(gl, [128, 128, 128, 255], { srgb: false }),
      earthDay: placeholderTexture(gl, [30, 50, 90, 255], { srgb: true }),
      earthNight: placeholderTexture(gl, [0, 0, 0, 255], { srgb: true }),
    };
  }

  /** Loads the real textures. `onLoaded` fires after each one so the caller can redraw. */
  async loadTextures(baseUrl: string, onLoaded: () => void): Promise<void> {
    const gl = this.gl;
    const jobs = (Object.keys(TEXTURE_URLS) as Array<keyof BodyTextures>).map(async (key) => {
      const tex = await loadTexture(gl, baseUrl + TEXTURE_URLS[key], { srgb: key !== 'moonSlope' });
      gl.deleteTexture(this.textures[key]);
      this.textures[key] = tex;
      onLoaded();
    });
    await Promise.all(jobs);
  }

  getTextures(): Readonly<BodyTextures> {
    return this.textures;
  }

  /** Draws every body that is on screen. `only` limits drawing to some bodies. */
  draw(cam: Camera, inputs: FrameInputs, width: number, height: number, only?: BodyKind[], systemMix = 0): void {
    const gl = this.gl;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); // premultiplied colour
    gl.disable(gl.DEPTH_TEST);

    const basis = [...cam.right, ...cam.up, ...cam.forward];
    for (const body of drawOrder(placeBodies(inputs, systemMix), cam.pos)) {
      if (only && !only.includes(body.kind)) continue;
      const rel = sub(body.pos, cam.pos); // double precision here, float32 only after this
      const rect = bodyRect(rel, body.boundRadius, cam, width / height, 4 / Math.min(width, height));
      if (!rect) continue;

      const p = this.programs[body.kind];
      gl.useProgram(p.handle);
      gl.uniform4f(p.loc('uRect'), rect[0], rect[1], rect[2], rect[3]);
      gl.uniform2f(p.loc('uResolution'), width, height);
      gl.uniformMatrix3fv(p.loc('uCamBasis'), false, basis);
      gl.uniform1f(p.loc('uTanHalfFov'), cam.tanHalfFov);
      gl.uniform3f(p.loc('uBodyPos'), rel[0], rel[1], rel[2]);
      gl.uniform1f(p.loc('uBodyRadius'), body.radius);
      gl.uniform3f(p.loc('uSunDir'), inputs.sunDir[0], inputs.sunDir[1], inputs.sunDir[2]);
      gl.uniform1f(p.loc('uTimeS'), inputs.timeS);

      if (body.kind === 'moon') {
        gl.uniform3f(p.loc('uEarthPosKm'), inputs.earthPosKm[0], inputs.earthPosKm[1], inputs.earthPosKm[2]);
        this.bind(p, 'uAlbedo', 0, this.textures.moonColor);
        this.bind(p, 'uSlope', 1, this.textures.moonSlope);
      } else if (body.kind === 'earth') {
        gl.uniformMatrix3fv(p.loc('uEarthRot'), false, inputs.earthRot);
        this.bind(p, 'uDay', 0, this.textures.earthDay);
        this.bind(p, 'uNight', 1, this.textures.earthNight);
      }
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.disable(gl.BLEND);
  }

  dispose(): void {
    for (const p of Object.values(this.programs)) this.gl.deleteProgram(p.handle);
    for (const t of Object.values(this.textures)) this.gl.deleteTexture(t);
  }

  private bind(p: Program, name: string, unit: number, tex: WebGLTexture): void {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(p.loc(name), unit);
  }
}

/** Camera that looks at `target` from `eye`, with `upHint` roughly up. */
export function lookAt(eye: Vec3, target: Vec3, upHint: Vec3, tanHalfFov: number): Camera {
  const f = sub(target, eye);
  const fl = length(f);
  const forward: Vec3 = fl > 0 ? scale(f, 1 / fl) : [1, 0, 0];
  let right = cross(forward, upHint);
  const rl = length(right);
  right = rl > 1e-9 ? scale(right, 1 / rl) : [0, 1, 0];
  const up = cross(right, forward);
  return { pos: [eye[0], eye[1], eye[2]], right, up, forward, tanHalfFov };
}
