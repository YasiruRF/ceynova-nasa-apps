export interface GlExtensions {
  colorBufferFloat: boolean;
  colorBufferHalfFloat: boolean;
  textureFloatLinear: boolean;
}

export type GlContextResult =
  | {
      ok: true;
      gl: WebGL2RenderingContext;
      extensions: GlExtensions;
    }
  | {
      ok: false;
      reason: string;
    };

/**
 * Creates a WebGL2 context and probes optional float render-target extensions
 * per docs/CONTRACTS.md §8 and web/src/gl/CLAUDE.md.
 */
export function createGlContext(canvas: HTMLCanvasElement): GlContextResult {
  if (typeof WebGL2RenderingContext === 'undefined') {
    return {
      ok: false,
      reason: 'WebGL2 is not supported by this browser. 2D views remain available.',
    };
  }

  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: true,
    depth: true,
    powerPreference: 'high-performance',
  });

  if (!gl) {
    return {
      ok: false,
      reason: 'WebGL2 context creation failed or is disabled. 2D views remain available.',
    };
  }

  const extensions: GlExtensions = {
    colorBufferFloat: Boolean(gl.getExtension('EXT_color_buffer_float')),
    colorBufferHalfFloat: Boolean(gl.getExtension('EXT_color_buffer_half_float')),
    textureFloatLinear: Boolean(gl.getExtension('OES_texture_float_linear')),
  };

  return { ok: true, gl, extensions };
}
