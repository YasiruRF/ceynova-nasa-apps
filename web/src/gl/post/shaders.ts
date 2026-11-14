import { HEADER } from '../shaders/chunks';

/**
 * Post-processing shaders: bloom (downsample and upsample chain), then the final pass
 * that applies exposure, ACES tone mapping, sRGB encoding, dither and optional grain.
 * Colour pipeline: docs/CONTRACTS.md section 8.
 */

/** One triangle that covers the screen, from gl_VertexID alone. */
export const FULLSCREEN_VERT = `${HEADER}
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`;

const DECODE = `
// Undoes the squeeze applied by emit() when the scene target is RGBA8 (LDR is defined).
vec3 decodeScene(vec3 v) {
#ifdef LDR
  v = min(v, vec3(0.9975));
  v = v * v;
  return v / (1.0 - v);
#else
  return v;
#endif
}
`;

/**
 * First bloom pass: scene to half resolution, keeping only what is brighter than the
 * threshold. Each sample is weighted by 1 / (1 + brightness) so one very bright pixel
 * (the Sun, an ocean glint) does not flicker as it moves between pixels.
 */
export const BLOOM_PREFILTER_FRAG = `${HEADER}
uniform sampler2D uSrc;
uniform vec2 uTexel;      // size of one source texel in uv
uniform float uThreshold; // linear brightness where bloom starts
in vec2 vUv;
out vec4 fragColor;
${DECODE}
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
void main() {
  vec3 sum = vec3(0.0);
  float wsum = 0.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec3 c = decodeScene(texture(uSrc, vUv + vec2(float(x), float(y)) * uTexel * 1.5).rgb);
      float w = 1.0 / (1.0 + luma(c));
      sum += c * w;
      wsum += w;
    }
  }
  vec3 c = sum / wsum;
  float b = luma(c);
  float soft = clamp((b - uThreshold * 0.5) / max(uThreshold, 1e-4), 0.0, 1.0);
  c *= soft * soft * step(1e-6, b);
#ifdef LDR
  c = c / (1.0 + c); // the RGBA8 bloom chain stores a compressed value
#endif
  fragColor = vec4(c, 1.0);
}
`;

/** Bloom downsample: 13 taps, Jimenez, "Next Generation Post Processing in Call of Duty". */
export const BLOOM_DOWN_FRAG = `${HEADER}
uniform sampler2D uSrc;
uniform vec2 uTexel;
in vec2 vUv;
out vec4 fragColor;
void main() {
  vec2 t = uTexel;
  vec3 a = texture(uSrc, vUv + t * vec2(-2.0, 2.0)).rgb;
  vec3 b = texture(uSrc, vUv + t * vec2(0.0, 2.0)).rgb;
  vec3 c = texture(uSrc, vUv + t * vec2(2.0, 2.0)).rgb;
  vec3 d = texture(uSrc, vUv + t * vec2(-2.0, 0.0)).rgb;
  vec3 e = texture(uSrc, vUv).rgb;
  vec3 f = texture(uSrc, vUv + t * vec2(2.0, 0.0)).rgb;
  vec3 g = texture(uSrc, vUv + t * vec2(-2.0, -2.0)).rgb;
  vec3 h = texture(uSrc, vUv + t * vec2(0.0, -2.0)).rgb;
  vec3 i = texture(uSrc, vUv + t * vec2(2.0, -2.0)).rgb;
  vec3 j = texture(uSrc, vUv + t * vec2(-1.0, 1.0)).rgb;
  vec3 k = texture(uSrc, vUv + t * vec2(1.0, 1.0)).rgb;
  vec3 m = texture(uSrc, vUv + t * vec2(-1.0, -1.0)).rgb;
  vec3 n = texture(uSrc, vUv + t * vec2(1.0, -1.0)).rgb;
  vec3 col = e * 0.125 + (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625 + (j + k + m + n) * 0.125;
  fragColor = vec4(col, 1.0);
}
`;

/** Bloom upsample: 3x3 tent filter, added onto the next larger level by blending. */
export const BLOOM_UP_FRAG = `${HEADER}
uniform sampler2D uSrc;
uniform vec2 uTexel;
in vec2 vUv;
out vec4 fragColor;
void main() {
  vec2 t = uTexel;
  vec3 col = texture(uSrc, vUv).rgb * 4.0;
  col += (texture(uSrc, vUv + vec2(t.x, 0.0)).rgb + texture(uSrc, vUv - vec2(t.x, 0.0)).rgb +
          texture(uSrc, vUv + vec2(0.0, t.y)).rgb + texture(uSrc, vUv - vec2(0.0, t.y)).rgb) * 2.0;
  col += texture(uSrc, vUv + t).rgb + texture(uSrc, vUv - t).rgb +
         texture(uSrc, vUv + vec2(t.x, -t.y)).rgb + texture(uSrc, vUv + vec2(-t.x, t.y)).rgb;
  fragColor = vec4(col / 16.0, 1.0);
}
`;

/**
 * Final pass: scene plus bloom, exposure, ACES tone mapping, sRGB, dither, optional grain.
 * ACES curve: Krzysztof Narkowicz, "ACES Filmic Tone Mapping Curve" (2016).
 */
export const COMPOSITE_FRAG = `${HEADER}
uniform sampler2D uSrc;        // scene, linear light
uniform sampler2D uBloom;      // bloom, linear light
uniform vec2 uResolution;      // drawing buffer size, pixels
uniform float uBloomStrength;
uniform float uExposure;
uniform float uGrain;          // 0 turns grain off
uniform float uTimeS;          // seconds, only moves the grain pattern
in vec2 vUv;
out vec4 fragColor;
${DECODE}
vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}
vec3 toSrgb(vec3 c) {
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
void main() {
  vec3 scene = decodeScene(texture(uSrc, vUv).rgb);
  vec3 bloom = texture(uBloom, vUv).rgb;
#ifdef LDR
  bloom = bloom / max(1.0 - bloom, 0.02);
#endif
  vec3 col = (scene + bloom * uBloomStrength) * uExposure;
  col = toSrgb(aces(col));
  vec2 px = vUv * uResolution;
  float frame = floor(uTimeS * 24.0);
  float n = hash(px + frame * 17.0) - 0.5;
  col += n * uGrain * (1.0 - 0.6 * dot(col, vec3(0.333)));   // grain, strongest in the dark
  col += (hash(px + 91.7) - 0.5) / 255.0;                     // dither against banding
  fragColor = vec4(col, 1.0);
}
`;
