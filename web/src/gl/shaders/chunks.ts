/**
 * Shared GLSL ES 3.00 pieces for the body shaders (Moon, Earth, Sun).
 *
 * Frame: MOON_ME. Units: Moon radii (1 unit = 1737.4 km), relative to the camera, so the
 * camera is always at the origin. Positions are subtracted on the CPU in double precision
 * before they reach the shader; that is what keeps a true-scale scene stable in float32.
 */

export const HEADER = `#version 300 es
precision highp float;
precision highp sampler2D;
`;

/** Draws one screen rectangle from gl_VertexID alone (4 vertices, triangle strip). */
export const QUAD_VERT = `${HEADER}
uniform vec4 uRect; // clip-space rectangle: min x, min y, max x, max y
void main() {
  vec2 corner = vec2(float(gl_VertexID & 1), float((gl_VertexID >> 1) & 1));
  gl_Position = vec4(mix(uRect.xy, uRect.zw, corner), 0.0, 1.0);
}
`;

export const COMMON = `
uniform vec2 uResolution;   // drawing buffer size, pixels
uniform mat3 uCamBasis;     // columns: camera right, up, forward (MOON_ME)
uniform float uTanHalfFov;  // tangent of half the vertical field of view
uniform vec3 uBodyPos;      // body centre minus camera, Moon radii (MOON_ME)
uniform float uBodyRadius;  // Moon radii

const float PI = 3.14159265358979;

// Unit view ray through this pixel, MOON_ME.
vec3 viewRay() {
  vec2 ndc = gl_FragCoord.xy / uResolution * 2.0 - 1.0;
  float aspect = uResolution.x / uResolution.y;
  return normalize(uCamBasis * vec3(ndc.x * uTanHalfFov * aspect, ndc.y * uTanHalfFov, 1.0));
}

// Angle covered by one pixel, radians (small-angle).
float pixelAngle() {
  return 2.0 * uTanHalfFov / uResolution.y;
}

// Ray from the origin against a sphere at c with radius r.
// Uses the distance from the centre to the ray instead of the usual quadratic, which
// loses all precision in float32 when the sphere is far away compared with its size.
// cov is the anti-aliased pixel coverage of the disc; n is the surface normal.
bool sphere(vec3 c, float r, vec3 rd, out float t, out vec3 n, out float cov) {
  float tc = dot(c, rd);
  vec3 l = c - tc * rd;
  float d = length(l);
  float px = max(tc, 0.0) * pixelAngle();
  cov = clamp(0.5 + (r - d) / max(px, 1e-12), 0.0, 1.0);
  if (tc <= 0.0 || cov <= 0.0) return false;
  float h = sqrt(max(r * r - d * d, 0.0));
  t = tc - h;
  n = normalize(-l - h * rd);
  return true;
}

// Equirectangular lookup for maps centred on 0 degrees longitude with north at the top.
// +X is longitude 0, +Y is longitude 90 east, +Z is north.
vec2 lonLatUv(vec3 n) {
  return vec2(atan(n.y, n.x) / (2.0 * PI) + 0.5, 0.5 - asin(clamp(n.z, -1.0, 1.0)) / PI);
}

// Mip level from the size of the pixel footprint on the sphere. Chosen by hand because
// screen-space derivatives of longitude break at the +-180 seam and at the poles.
float texLod(float mu, float t, float texHeight) {
  float footprint = t * pixelAngle() / (uBodyRadius * max(mu, 0.03)); // radians on the sphere
  return max(log2(max(footprint * texHeight / PI, 1e-9)), 0.0);
}

// Hash without sine, Dave Hoskins (MIT licence), https://www.shadertoy.com/view/4djSRW
float hash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}

float valueNoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash13(i), hash13(i + vec3(1, 0, 0)), f.x),
        mix(hash13(i + vec3(0, 1, 0)), hash13(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash13(i + vec3(0, 0, 1)), hash13(i + vec3(1, 0, 1)), f.x),
        mix(hash13(i + vec3(0, 1, 1)), hash13(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}

float fbm(vec3 p) {
  float sum = 0.0;
  float amp = 0.5;
  for (int i = 0; i < FBM_OCTAVES; i++) {
    sum += amp * valueNoise(p);
    p = p * 2.03 + vec3(17.1, 3.7, 9.2);
    amp *= 0.5;
  }
  return sum;
}

// Interleaved gradient noise, Jorge Jimenez, "Next Generation Post Processing in Call of Duty".
float ign(vec2 px) {
  return fract(52.9829189 * fract(dot(px, vec2(0.06711056, 0.00583715))));
}

// Writes premultiplied colour. Without float render targets (LDR is defined) the linear
// value is squeezed into 0..1 so an RGBA8 target can still hold bright highlights; the
// post chain undoes it (docs/CONTRACTS.md section 8, extension fallbacks).
vec4 emit(vec3 premultiplied, float alpha) {
#ifdef LDR
  premultiplied = sqrt(premultiplied / (1.0 + premultiplied));
#endif
  return vec4(premultiplied, alpha);
}
`;
