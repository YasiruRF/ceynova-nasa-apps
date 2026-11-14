import type { GlExtensions } from '../context';
import { createProgram, type Program } from '../program';
import {
  BLOOM_DOWN_FRAG,
  BLOOM_PREFILTER_FRAG,
  BLOOM_UP_FRAG,
  COMPOSITE_FRAG,
  FULLSCREEN_VERT,
} from './shaders';

/** Scene and bloom buffers are float when the device can render to float, else RGBA8. */
export type HdrFormat = 'rgba16f' | 'rgba8';

/**
 * docs/CONTRACTS.md section 8, extension fallbacks: without render-to-float the chain
 * falls back to RGBA8 (bloom is at half resolution in both cases).
 */
export function pickHdrFormat(ext: GlExtensions, forceLdr = false): HdrFormat {
  if (forceLdr) return 'rgba8';
  return ext.colorBufferFloat || ext.colorBufferHalfFloat ? 'rgba16f' : 'rgba8';
}

/** Sizes of the bloom levels: half resolution first, halving until a side would drop below 8. */
export function bloomSizes(width: number, height: number, maxLevels = 6): Array<[number, number]> {
  const sizes: Array<[number, number]> = [];
  let w = Math.max(1, Math.floor(width / 2));
  let h = Math.max(1, Math.floor(height / 2));
  while (sizes.length < maxLevels && (sizes.length === 0 || Math.min(w, h) >= 8)) {
    sizes.push([w, h]);
    w = Math.max(1, Math.floor(w / 2));
    h = Math.max(1, Math.floor(h / 2));
  }
  return sizes;
}

export interface PostSettings {
  exposure: number;
  bloomStrength: number; // 0 turns bloom off
  bloomThreshold: number;
  grain: number; // 0 turns grain off
  timeS: number;
}

interface Target {
  fbo: WebGLFramebuffer;
  tex: WebGLTexture;
  w: number;
  h: number;
}

/** Owns the scene buffer and runs bloom plus the final tone-mapping pass. */
export class PostChain {
  readonly format: HdrFormat;
  private readonly gl: WebGL2RenderingContext;
  private readonly prefilter: Program;
  private readonly down: Program;
  private readonly up: Program;
  private readonly composite: Program;
  private scene: Target | null = null;
  private levels: Target[] = [];

  constructor(gl: WebGL2RenderingContext, format: HdrFormat) {
    this.gl = gl;
    this.format = format;
    const defines = format === 'rgba8' ? ['LDR'] : [];
    this.prefilter = createProgram(gl, FULLSCREEN_VERT, BLOOM_PREFILTER_FRAG, defines);
    this.down = createProgram(gl, FULLSCREEN_VERT, BLOOM_DOWN_FRAG, defines);
    this.up = createProgram(gl, FULLSCREEN_VERT, BLOOM_UP_FRAG, defines);
    this.composite = createProgram(gl, FULLSCREEN_VERT, COMPOSITE_FRAG, defines);
  }

  get width(): number {
    return this.scene?.w ?? 0;
  }

  get height(): number {
    return this.scene?.h ?? 0;
  }

  resize(width: number, height: number): void {
    if (this.scene && this.scene.w === width && this.scene.h === height) return;
    this.release();
    this.scene = this.createTarget(width, height);
    this.levels = bloomSizes(width, height).map(([w, h]) => this.createTarget(w, h));
  }

  /** Binds and clears the scene buffer. Draw the scene after this, then call render(). */
  beginScene(): void {
    const gl = this.gl;
    if (!this.scene) throw new Error('PostChain.resize must be called first');
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.scene.fbo);
    gl.viewport(0, 0, this.scene.w, this.scene.h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  /** Runs bloom and writes the tone-mapped image to the canvas. */
  render(s: PostSettings): void {
    const gl = this.gl;
    const scene = this.scene;
    if (!scene) return;
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.activeTexture(gl.TEXTURE0);

    const bloomOn = s.bloomStrength > 0 && this.levels.length > 0;
    if (bloomOn) {
      this.pass(this.prefilter, scene, this.levels[0], (p) => gl.uniform1f(p.loc('uThreshold'), s.bloomThreshold));
      for (let i = 1; i < this.levels.length; i++) this.pass(this.down, this.levels[i - 1], this.levels[i]);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      for (let i = this.levels.length - 1; i > 0; i--) this.pass(this.up, this.levels[i], this.levels[i - 1]);
      gl.disable(gl.BLEND);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, scene.w, scene.h);
    const p = this.composite;
    gl.useProgram(p.handle);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, scene.tex);
    gl.uniform1i(p.loc('uSrc'), 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.levels[0]?.tex ?? scene.tex);
    gl.uniform1i(p.loc('uBloom'), 1);
    gl.uniform2f(p.loc('uResolution'), scene.w, scene.h);
    // The upsample chain adds every level together, so divide by the level count.
    gl.uniform1f(p.loc('uBloomStrength'), bloomOn ? s.bloomStrength / this.levels.length : 0);
    gl.uniform1f(p.loc('uExposure'), s.exposure);
    gl.uniform1f(p.loc('uGrain'), s.grain);
    gl.uniform1f(p.loc('uTimeS'), s.timeS);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.activeTexture(gl.TEXTURE0);
  }

  dispose(): void {
    this.release();
    for (const p of [this.prefilter, this.down, this.up, this.composite]) this.gl.deleteProgram(p.handle);
  }

  private pass(p: Program, src: Target, dst: Target, extra?: (p: Program) => void): void {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo);
    gl.viewport(0, 0, dst.w, dst.h);
    gl.useProgram(p.handle);
    gl.bindTexture(gl.TEXTURE_2D, src.tex);
    gl.uniform1i(p.loc('uSrc'), 0);
    gl.uniform2f(p.loc('uTexel'), 1 / src.w, 1 / src.h);
    extra?.(p);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  private createTarget(w: number, h: number): Target {
    const gl = this.gl;
    const tex = gl.createTexture();
    const fbo = gl.createFramebuffer();
    if (!tex || !fbo) throw new Error('could not create render target');
    gl.bindTexture(gl.TEXTURE_2D, tex);
    if (this.format === 'rgba16f') {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
      throw new Error(`render target ${this.format} ${w}x${h} is incomplete`);
    }
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { fbo, tex, w, h };
  }

  private release(): void {
    const gl = this.gl;
    for (const t of [this.scene, ...this.levels]) {
      if (!t) continue;
      gl.deleteFramebuffer(t.fbo);
      gl.deleteTexture(t.tex);
    }
    this.scene = null;
    this.levels = [];
  }
}
