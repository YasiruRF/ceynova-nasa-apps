/** Compiles and links a GLSL ES 3.00 program and caches uniform locations. */
export interface Program {
  handle: WebGLProgram;
  loc: (name: string) => WebGLUniformLocation | null;
}

const VERSION = '#version 300 es\n';

/** Puts `#define` lines directly after the version line, where GLSL requires them. */
export function withDefines(source: string, defines: string[]): string {
  if (!source.startsWith(VERSION)) throw new Error('shader must start with "#version 300 es"');
  const lines = defines.map((d) => `#define ${d}\n`).join('');
  return VERSION + lines + source.slice(VERSION.length);
}

function compile(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('could not create shader');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader) ?? 'unknown error';
    gl.deleteShader(shader);
    throw new Error(`shader compile failed: ${log}`);
  }
  return shader;
}

export function createProgram(
  gl: WebGL2RenderingContext,
  vertex: string,
  fragment: string,
  defines: string[] = [],
): Program {
  const vs = compile(gl, gl.VERTEX_SHADER, withDefines(vertex, defines));
  const fs = compile(gl, gl.FRAGMENT_SHADER, withDefines(fragment, defines));
  const handle = gl.createProgram();
  if (!handle) throw new Error('could not create program');
  gl.attachShader(handle, vs);
  gl.attachShader(handle, fs);
  gl.linkProgram(handle);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(handle, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(handle) ?? 'unknown error';
    gl.deleteProgram(handle);
    throw new Error(`program link failed: ${log}`);
  }
  const cache = new Map<string, WebGLUniformLocation | null>();
  return {
    handle,
    loc: (name) => {
      if (!cache.has(name)) cache.set(name, gl.getUniformLocation(handle, name));
      return cache.get(name) ?? null;
    },
  };
}
