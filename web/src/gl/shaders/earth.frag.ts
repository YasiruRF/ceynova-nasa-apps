import { COMMON, HEADER } from './chunks';

/**
 * Earth sphere, lit by uSunDir: day map, city lights on the night side, ocean glint,
 * procedural clouds and a single-scattering atmosphere.
 *
 * Textures: NASA Blue Marble Next Generation (day) and NASA Black Marble 2016 (night).
 * Illustrative: the clouds are procedural noise, not weather data, and the atmosphere is a
 * simple Rayleigh plus Mie model. Earth is drawn as a perfect sphere (assumption).
 *
 * Inside this shader lengths are in Earth radii so the constants below read naturally.
 */
export const EARTH_FRAG = `${HEADER}
${COMMON}
uniform sampler2D uDay;    // day colour map, sRGB, centred on 0 deg longitude
uniform sampler2D uNight;  // night lights map, sRGB
uniform mat3 uEarthRot;    // MOON_ME direction to Earth-fixed direction
uniform vec3 uSunDir;      // unit vector Moon to Sun, MOON_ME (parallel light; Earth is ~0.15 deg away)
uniform float uTimeS;      // seconds, ambient animation only (cloud drift)

out vec4 fragColor;

// Atmosphere model (assumption): top at 100 km, scale heights 8 km (Rayleigh) and 1.2 km (Mie),
// sea-level Rayleigh scattering 5.8, 13.5, 33.1 per 1e6 m. Converted to Earth radii (6371 km).
const float RA = 1.0157;
const float HR = 0.0012557;
const float HM = 0.00018835;
const vec3 BETA_R = vec3(36.95, 86.01, 210.88);
const float BETA_M = 25.5;
const float MIE_G = 0.76;
const float SUN_SKY = 9.0;      // display brightness of the scattered light
const float SUN_GROUND = 1.7;   // display brightness of the lit surface
const float NIGHT_GAIN = 1.6;   // display brightness of city lights
const float TEX_HEIGHT = 2048.0;

// Optical depth (Rayleigh, Mie) from p toward the Sun, out to the top of the atmosphere.
// Samples below the surface are extremely dense, which is what makes the night side dark.
vec2 depthToSun(vec3 p, vec3 sunDir) {
  float b = dot(p, sunDir);
  float reach = -b + sqrt(max(b * b - dot(p, p) + RA * RA, 0.0));
  float ds = reach / float(LIGHT_STEPS);
  vec2 od = vec2(0.0);
  for (int j = 0; j < LIGHT_STEPS; j++) {
    vec3 q = p + sunDir * ((float(j) + 0.5) * ds);
    float h = max(length(q) - 1.0, -0.012);
    od += exp(-h / vec2(HR, HM)) * ds;
  }
  return od;
}

float clouds(vec3 p) {
  float a = uTimeS * 0.003;
  p.xy = mat2(cos(a), -sin(a), sin(a), cos(a)) * p.xy;
  vec3 q = p * 2.4;
#ifdef CLOUD_WARP
  q += 0.55 * vec3(fbm(q * 1.6 + 3.1), fbm(q * 1.6 + 7.9), fbm(q * 1.6 + 1.3));
#endif
  float f = fbm(q) + 0.30 * fbm(q * 4.3 + 11.0) + 0.12 * fbm(q * 13.0 + 5.0);
  float band = 0.05 * cos(asin(clamp(p.z, -1.0, 1.0)) * 6.0);
  float c = smoothstep(0.74, 1.02, f + band);
  return c * c * (3.0 - 2.0 * c) * 0.92;
}

void main() {
  vec3 rd = viewRay();
  vec3 c = uBodyPos / uBodyRadius;
  float tc = dot(c, rd);
  if (tc <= 0.0) discard;
  vec3 l = c - tc * rd;
  float d2 = dot(l, l);
  if (d2 > RA * RA) discard;

  float px = tc * pixelAngle();
  float cov = clamp(0.5 + (1.0 - sqrt(d2)) / max(px, 1e-12), 0.0, 1.0);
  bool ground = d2 < 1.0;
  float half_ = sqrt(RA * RA - d2);
  float t0 = tc - half_;
  float tg = tc - sqrt(max(1.0 - d2, 0.0));
  float t1 = ground ? tg : tc + half_;

  // Single scattering along the view ray.
  float cosT = dot(rd, uSunDir);
  float phaseR = 3.0 / (16.0 * PI) * (1.0 + cosT * cosT);
  float g2 = MIE_G * MIE_G;
  float phaseM = 3.0 / (8.0 * PI) * ((1.0 - g2) * (1.0 + cosT * cosT)) /
                 ((2.0 + g2) * pow(1.0 + g2 - 2.0 * MIE_G * cosT, 1.5));
  float dt = (t1 - t0) / float(VIEW_STEPS);
  // Fixed mid-point samples: the result changes smoothly from pixel to pixel, so there is
  // no visible noise pattern. Limb rays get a small jitter to hide the low step count.
  float jitter = ground ? 0.5 : mix(0.35, 0.65, ign(gl_FragCoord.xy));
  vec2 od = vec2(0.0);
  vec3 sumR = vec3(0.0);
  vec3 sumM = vec3(0.0);
  for (int i = 0; i < VIEW_STEPS; i++) {
    vec3 p = (t0 + (float(i) + jitter) * dt) * rd - c;
    float h = max(length(p) - 1.0, 0.0);
    vec2 dens = exp(-h / vec2(HR, HM)) * dt;
    od += dens;
    vec2 odl = depthToSun(p, uSunDir);
    vec3 att = exp(-(BETA_R * (od.x + odl.x) + BETA_M * 1.1 * (od.y + odl.y)));
    sumR += dens.x * att;
    sumM += dens.y * att;
  }
  vec3 sky = SUN_SKY * (sumR * BETA_R * phaseR + sumM * BETA_M * phaseM);
  vec3 viewT = exp(-(BETA_R * od.x + BETA_M * 1.1 * od.y));

  vec3 surface = vec3(0.0);
  if (cov > 0.0) {
    vec3 n = ground ? normalize(tg * rd - c) : normalize(-l);
    vec3 ne = uEarthRot * n;
    vec2 uv = lonLatUv(ne);
    float mu = max(dot(n, -rd), 0.0);
    float lod = texLod(mu, tg * uBodyRadius, TEX_HEIGHT);
    vec3 day = textureLod(uDay, uv, lod).rgb;
    vec3 night = textureLod(uNight, uv, lod).rgb;
    // The day map shows water as blue; use that as the water mask for the glint.
    float water = smoothstep(0.0, 0.02, day.b - max(day.r, day.g));
    float cloud = clouds(ne);

    float mu0 = dot(n, uSunDir);
    vec2 odg = depthToSun(n * 1.0002, uSunDir);
    vec3 sunT = exp(-(BETA_R * odg.x + BETA_M * 1.1 * odg.y)); // reddens the light near the terminator
    vec3 light = max(mu0, 0.0) * sunT * SUN_GROUND;

    vec3 col = day * light;
    vec3 hv = normalize(uSunDir - rd);
    float nh = max(dot(n, hv), 0.0);
    float glint = (0.9 * pow(nh, 600.0) + 0.10 * pow(nh, 60.0)) * water * (1.0 - cloud);
    col += glint * sunT * SUN_GROUND;
    col = mix(col, vec3(0.86) * light, cloud);

    // City lights where the Sun is below the local horizon. The Black Marble image has a
    // dark blue base map under the lights; subtract it so only the lights glow.
    vec3 lights = pow(max(night - vec3(0.035, 0.04, 0.075), 0.0), vec3(1.25)) * vec3(1.0, 0.82, 0.55);
    col += lights * NIGHT_GAIN * (1.0 - smoothstep(-0.08, 0.06, mu0)) * (1.0 - 0.7 * cloud);

    surface = col * viewT;
  }

  fragColor = emit(surface * cov + sky, cov);
}
`;
