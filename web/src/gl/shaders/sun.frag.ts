import { COMMON, HEADER } from './chunks';

/**
 * Sun disc with limb darkening, slow surface grain and a soft corona.
 *
 * Illustrative: the surface pattern and corona are procedural, not solar imagery.
 * Limb darkening uses a linear law I(mu) = 1 - u (1 - mu) with stronger darkening in
 * blue than red, which is why the edge of the disc looks warmer than the centre.
 */
export const SUN_FRAG = `${HEADER}
${COMMON}
uniform float uTimeS; // seconds, ambient animation only

out vec4 fragColor;

const vec3 SUN_COLOR = vec3(1.0, 0.88, 0.70);
const float SUN_L = 48.0;                      // display brightness, far above white so it blooms
const vec3 LIMB_U = vec3(0.47, 0.68, 0.88);    // approximate linear limb-darkening coefficients (assumption)
const float CORONA_REACH = 6.0;                // corona is drawn out to this many solar radii

void main() {
  vec3 rd = viewRay();
  float tc = dot(uBodyPos, rd);
  if (tc <= 0.0) discard;
  vec3 l = uBodyPos - tc * rd;
  float d = length(l);
  float r = uBodyRadius;
  float rho = d / r;
  if (rho > CORONA_REACH) discard;
  float cov = clamp(0.5 + (r - d) / max(tc * pixelAngle(), 1e-12), 0.0, 1.0);

  vec3 disc = vec3(0.0);
  if (cov > 0.0) {
    float mu = sqrt(max(1.0 - rho * rho, 0.0));
    vec3 n = normalize(-l - sqrt(max(r * r - d * d, 0.0)) * rd);
    float slow = uTimeS * 0.015;
    float cells = fbm(n * 22.0 + vec3(slow, -slow, slow * 0.5));
    float fine = valueNoise(n * 150.0 + vec3(-slow * 3.0, slow * 2.0, slow));
    float large = fbm(n * 3.5 + vec3(slow * 0.2));
    float grain = 0.62 + 0.50 * cells + 0.12 * fine + 0.22 * large;
    disc = SUN_COLOR * SUN_L * (1.0 - LIMB_U * (1.0 - mu)) * grain;
  }

  // Corona: steep inner glow plus a long faint tail, broken into soft streamers.
  float x = max(rho - 1.0, 0.0);
  vec3 q = normalize(-l + vec3(1e-9));
  float streamers = 0.55 + 0.9 * valueNoise(q * 3.2 + vec3(uTimeS * 0.004)) * valueNoise(q * 9.0 - vec3(uTimeS * 0.006));
  float glow = 0.050 * exp(-x * 9.0) + 0.012 * streamers / pow(1.0 + x * 2.2, 3.0);
  glow *= smoothstep(CORONA_REACH, CORONA_REACH * 0.55, rho);
  vec3 corona = SUN_L * glow * vec3(1.0, 0.90, 0.78);

  fragColor = emit(disc * cov + corona * (1.0 - cov), cov);
}
`;
