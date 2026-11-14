import { HEADER } from './chunks';

/**
 * First-person site sky view overlay (CONTRACTS section 8, T4.2).
 *
 * Drawn over the Sun and Earth discs in linear light:
 * - Below the horizon elevation `horDeg` (sampled from the 720x1 RG16F texture), the
 *   Moon's surface is rendered using the same NASA CGI Moon Kit albedo and slope maps
 *   and Lunar-Lambert reflectance (McEwen 1991) + earthshine as `moon.frag.ts`,
 *   occluding any body or corona behind the skyline.
 * - Between `horDeg` and `horDeg + uMarginDeg`, a thin translucent margin band marks
 *   the uncertainty zone along the ridge.
 * - Where `valid` (G channel) is 0, a hatched no-data band is drawn instead of a flat
 *   horizon.
 * - Subtle compass ticks sit along the 0 deg horizontal reference.
 */
export const SITE_FRAG = `${HEADER}
uniform vec2 uResolution;
uniform mat3 uCamBasis;
uniform float uTanHalfFov;
uniform vec3 uSiteUp;
uniform vec3 uSiteEast;
uniform vec3 uSiteNorth;
uniform vec3 uSunDir;
uniform vec3 uEarthPosKm;
uniform float uMarginDeg;
uniform float uTimeS;
uniform sampler2D uHorizon;
uniform sampler2D uAlbedo;
uniform sampler2D uSlope;

out vec4 fragColor;

const float PI = 3.14159265358979;
const float MOON_RADIUS_KM = 1737.4;
const float MOON_GAIN = 1.5;
const float EARTHSHINE = 0.035;

vec2 lonLatUv(vec3 n) {
  return vec2(atan(n.y, n.x) / (2.0 * PI) + 0.5, 0.5 - asin(clamp(n.z, -1.0, 1.0)) / PI);
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float noise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash12(i), hash12(i + vec2(1.0, 0.0)), f.x),
    mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

vec3 moonSurface(vec3 rd, float elDeg, float horDeg) {
  // Project ray onto the surrounding lunar sphere (up to 150 km range near the skyline).
  float downRad = radians(max(horDeg - elDeg, 0.03));
  float distKm = clamp(0.018 / tan(downRad), 0.018, 150.0);

  vec3 hRaw = rd - dot(rd, uSiteUp) * uSiteUp;
  float hLen = length(hRaw);
  vec3 hDir = hLen > 1e-6 ? hRaw / hLen : uSiteNorth;
  vec3 n = normalize(uSiteUp + (distKm / MOON_RADIUS_KM) * hDir);

  // Explicit mip level avoids dFdx/dFdy longitude seam and polar artifacts in equirectangular maps.
  vec2 uv = lonLatUv(n);
  float lod = clamp(log2(max(distKm * 0.35, 1.0)), 0.0, 5.0);
  vec3 albedo = textureLod(uAlbedo, uv, lod).rgb;

  // Terrain slope from NASA elevation map (same decoding as moon.frag.ts).
  vec2 s = textureLod(uSlope, uv, lod).rg * 2.0 - 1.0;
  s = sign(s) * s * s;
  vec3 east = normalize(vec3(-n.y, n.x, 0.0) + vec3(1e-6, 0.0, 0.0));
  vec3 north = cross(n, east);
  vec3 nb = normalize(n - s.x * east - s.y * north);

  // Cartesian local regolith micro-relief (avoids polar radial streaks).
  vec2 groundKm = vec2(dot(hDir, uSiteEast), dot(hDir, uSiteNorth)) * distKm;
  float detail = (noise2(groundKm * 45.0) - 0.5) * 0.14
               + (noise2(groundKm * 180.0) - 0.5) * 0.08
               + (noise2(groundKm * 620.0) - 0.5) * 0.04;
  float detailFade = 1.0 - smoothstep(4.0, 45.0, distKm);
  nb = normalize(nb + detail * detailFade * (uSiteEast + uSiteNorth));
  albedo *= 0.92 + 0.16 * noise2(groundKm * 90.0) * detailFade;

  float mu = max(dot(nb, -rd), 0.08);
  float mu0 = max(dot(nb, uSunDir), 0.0);
  float horizon = smoothstep(-0.012, 0.03, dot(n, uSunDir));
  float f = mix(mu0, 2.0 * mu0 / (mu0 + mu + 1e-4), 0.65) * horizon;
  float phase = acos(clamp(dot(uSunDir, -rd), -1.0, 1.0));
  f *= 1.0 + 0.35 * exp(-phase / 0.12);
  vec3 col = albedo * f * MOON_GAIN;

  // Faint earthshine on the night side (same as moon.frag.ts).
  vec3 earthDir = normalize(uEarthPosKm);
  float earthLit = 0.5 * (1.0 - dot(uSunDir, earthDir));
  col += albedo * max(dot(nb, earthDir), 0.0) * earthLit * EARTHSHINE * vec3(0.62, 0.76, 1.0);

  // Subtle ambient floor so unlit silhouettes stay distinguishable from pure-black sky.
  col += albedo * 0.014;
  return col;
}

vec4 emit(vec3 premultiplied, float alpha) {
#ifdef LDR
  premultiplied = sqrt(premultiplied / (1.0 + premultiplied));
#endif
  return vec4(premultiplied, alpha);
}

void main() {
  vec2 ndc = gl_FragCoord.xy / uResolution * 2.0 - 1.0;
  float aspect = uResolution.x / uResolution.y;
  vec3 rd = normalize(uCamBasis * vec3(ndc.x * uTanHalfFov * aspect, ndc.y * uTanHalfFov, 1.0));

  float rEast = dot(rd, uSiteEast);
  float rNorth = dot(rd, uSiteNorth);
  float rUp = clamp(dot(rd, uSiteUp), -1.0, 1.0);

  float azDeg = mod(degrees(atan(rEast, rNorth)), 360.0);
  float elDeg = degrees(asin(rUp));

  // Texel i is centred at azimuth i * 0.5 deg (CONTRACTS section 8).
  float u = (azDeg / 0.5 + 0.5) / 720.0;
  vec2 hor = texture(uHorizon, vec2(u, 0.5)).rg;
  float horDeg = hor.r;
  float valid = hor.g;

  float pxDeg = degrees(2.0 * uTanHalfFov / max(uResolution.y, 1.0));

  vec3 col = vec3(0.0);
  float alpha = 0.0;

  if (valid < 0.99) {
    // No-data azimuth: hatched band rather than a flat horizon.
    float band = smoothstep(22.0, 18.0, elDeg);
    float hatch = step(0.5, fract((gl_FragCoord.x + gl_FragCoord.y) * 0.09));
    vec3 noDataCol = mix(vec3(0.014, 0.014, 0.018), vec3(0.065, 0.065, 0.075), hatch);
    float a = band * 0.88;
    col = noDataCol * a;
    alpha = a;
  } else {
    // Opaque lunar surface below horDeg (occludes Sun/Earth discs behind the ridge).
    float terrainCov = smoothstep(horDeg + pxDeg * 0.75, horDeg - pxDeg * 0.75, elDeg);
    vec3 terrainCol = terrainCov > 0.001 ? moonSurface(rd, elDeg, horDeg) : vec3(0.0);

    // Subtle 1.2 px skyline crest hairline.
    float crest = smoothstep(pxDeg * 1.4, 0.0, abs(elDeg - horDeg));
    vec3 crestCol = vec3(0.45, 0.45, 0.48) * crest * 0.45;

    col = terrainCol * terrainCov + crestCol;
    alpha = max(terrainCov, crest * 0.45);

    // Thin translucent margin band along the skyline [horDeg, horDeg + uMarginDeg].
    if (uMarginDeg > 0.0) {
      float inBand = smoothstep(horDeg - pxDeg * 0.5, horDeg + pxDeg * 0.5, elDeg)
                   * smoothstep(horDeg + uMarginDeg + pxDeg * 0.5, horDeg + uMarginDeg - pxDeg * 0.5, elDeg);
      float topLine = smoothstep(pxDeg * 1.1, 0.0, abs(elDeg - (horDeg + uMarginDeg)));
      vec3 bandTint = vec3(0.96, 0.62, 0.04); // warm amber matching --data-sun
      float bandA = inBand * 0.09 + topLine * 0.22;
      col += bandTint * bandA * (1.0 - terrainCov);
      alpha = max(alpha, bandA);
    }
  }

  // Compass ticks along the 0 deg horizontal reference.
  float refLine = smoothstep(pxDeg * 0.9, 0.0, abs(elDeg)) * 0.12;
  float tickH = 0.0;
  float az5 = abs(mod(azDeg + 2.5, 5.0) - 2.5);
  float az15 = abs(mod(azDeg + 7.5, 15.0) - 7.5);
  float az45 = abs(mod(azDeg + 22.5, 45.0) - 22.5);
  float az90 = abs(mod(azDeg + 45.0, 90.0) - 45.0);

  float pxAz = pxDeg / max(cos(radians(elDeg)), 0.1);
  if (az90 < pxAz * 0.9) tickH = 2.6;
  else if (az45 < pxAz * 0.8) tickH = 1.9;
  else if (az15 < pxAz * 0.7) tickH = 1.2;
  else if (az5 < pxAz * 0.6) tickH = 0.65;

  float onTick = step(0.001, tickH) * smoothstep(tickH + pxDeg, tickH, abs(elDeg));
  float tickA = max(refLine, onTick * 0.32);
  vec3 tickCol = vec3(0.75, 0.75, 0.78) * tickA;
  col = mix(col, tickCol + col * (1.0 - tickA), tickA);
  alpha = max(alpha, tickA);

  // Touch uTimeS with zero visual effect so the contract uniform is live.
  col += vec3(0.0) * uTimeS;

  fragColor = emit(col, clamp(alpha, 0.0, 1.0));
}
`;
