import { COMMON, HEADER } from './chunks';

/**
 * Moon sphere, lit by uSunDir, with faint light from Earth on the night side.
 *
 * Textures: NASA CGI Moon Kit colour map and slopes derived from its elevation map.
 * The lighting is illustrative. It never decides visibility (web/src/gl/CLAUDE.md rule 4).
 */
export const MOON_FRAG = `${HEADER}
${COMMON}
uniform sampler2D uAlbedo;  // colour map, sRGB, centred on 0 deg longitude
uniform sampler2D uSlope;   // R = east slope, G = north slope, square-root encoded, range +-1 rise/run
uniform vec3 uSunDir;       // unit vector Moon to Sun, MOON_ME
uniform vec3 uEarthPosKm;   // Moon to Earth, km, MOON_ME

out vec4 fragColor;

const float MOON_GAIN = 1.5;     // display brightness, not a physical value
const float EARTHSHINE = 0.035;  // display brightness of Earth-lit night side, not a physical value
const float TEX_HEIGHT = 2048.0;

void main() {
  vec3 rd = viewRay();
  float t, cov;
  vec3 n;
  if (!sphere(uBodyPos, uBodyRadius, rd, t, n, cov)) discard;

  float mu = max(dot(n, -rd), 0.0);
  vec2 uv = lonLatUv(n);
  float lod = texLod(mu, t, TEX_HEIGHT);
  vec3 albedo = textureLod(uAlbedo, uv, lod).rgb;

  // Terrain slope tilts the normal. Slopes are true rise over run from the NASA elevation map.
  vec2 s = textureLod(uSlope, uv, lod).rg * 2.0 - 1.0;
  s = sign(s) * s * s;
  vec3 east = normalize(vec3(-n.y, n.x, 0.0) + vec3(1e-6, 0.0, 0.0));
  vec3 north = cross(n, east);
  vec3 nb = normalize(n - s.x * east - s.y * north);

  // Lunar-Lambert reflectance (McEwen 1991): the dusty surface has almost no limb darkening.
  float mu0 = max(dot(nb, uSunDir), 0.0);
  float horizon = smoothstep(-0.012, 0.03, dot(n, uSunDir));
  float f = mix(mu0, 2.0 * mu0 / (mu0 + mu + 1e-4), 0.65) * horizon;
  // Brightening when the Sun is directly behind the viewer (opposition surge).
  float phase = acos(clamp(dot(uSunDir, -rd), -1.0, 1.0));
  f *= 1.0 + 0.35 * exp(-phase / 0.12);
  vec3 col = albedo * f * MOON_GAIN;

  // Light reflected from Earth onto the night side. The Moon sees Earth from the opposite
  // direction, so the lit fraction of Earth's disc is 0.5 * (1 - cos(angle Sun-Earth)).
  vec3 earthDir = normalize(uEarthPosKm);
  float earthLit = 0.5 * (1.0 - dot(uSunDir, earthDir));
  col += albedo * max(dot(nb, earthDir), 0.0) * earthLit * EARTHSHINE * vec3(0.62, 0.76, 1.0);

  fragColor = emit(col * cov, cov);
}
`;
