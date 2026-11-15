/**
 * Uniform names. CONTRACT_UNIFORMS is docs/CONTRACTS.md section 8, verbatim: names,
 * types and meanings must not change here without changing the contract first.
 * INTERNAL_UNIFORMS are renderer plumbing (camera, textures, post-processing); they
 * carry no clock or science data.
 */
export const CONTRACT_UNIFORMS = {
  uSunDir: 'vec3',
  uEarthPosKm: 'vec3',
  uSunAngRad: 'float',
  uEarthAngRad: 'float',
  uSiteUp: 'vec3',
  uSiteEast: 'vec3',
  uSiteNorth: 'vec3',
  uMarginDeg: 'float',
  uExag: 'float',
  uResolution: 'vec2',
  uTimeS: 'float',
} as const;

export const INTERNAL_UNIFORMS = {
  // camera and body placement
  uRect: 'vec4', // screen rectangle of the body quad, in clip coordinates
  uCamBasis: 'mat3', // columns: camera right, up, forward, in MOON_ME
  uTanHalfFov: 'float', // tangent of half the vertical field of view
  uBodyPos: 'vec3', // body centre minus camera position, Moon radii, MOON_ME
  uBodyRadius: 'float', // Moon radii
  uEarthRot: 'mat3', // MOON_ME direction to Earth-fixed direction
  // textures
  uAlbedo: 'sampler2D',
  uSlope: 'sampler2D',
  uDay: 'sampler2D',
  uNight: 'sampler2D',
  uHorizon: 'sampler2D',
  // illustrative lander (site view)
  uLanderOn: 'float', // 1 draws the generic lander
  uObsHeightM: 'float', // eye height above ground, m
  // post-processing
  uSrc: 'sampler2D',
  uBloom: 'sampler2D',
  uTexel: 'vec2',
  uThreshold: 'float',
  uBloomStrength: 'float',
  uExposure: 'float',
  uGrain: 'float',
} as const;

export type UniformType = 'float' | 'vec2' | 'vec3' | 'vec4' | 'mat3' | 'sampler2D';

/** Finds every `uniform <type> <name>;` declaration in a GLSL source string. */
export function declaredUniforms(source: string): Array<{ name: string; type: string }> {
  const out: Array<{ name: string; type: string }> = [];
  const re = /uniform\s+(?:(?:highp|mediump|lowp)\s+)?(\w+)\s+(\w+)\s*;/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(source)) !== null) out.push({ type: m[1], name: m[2] });
  return out;
}
