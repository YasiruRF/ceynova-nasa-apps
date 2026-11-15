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
// Illustrative lander (not a contract uniform): 1.0 draws it; eye height above ground in m.
uniform float uLanderOn;
uniform float uObsHeightM;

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

  // Mild ambient floor so the ground can still be read at lunar night (illustrative, not a physical value),
  // and stays clearly separated from the pure-black sky.
  col += albedo * 0.13 + vec3(0.030, 0.032, 0.040);
  return col;
}

// ---------------------------------------------------------------------------
// Illustrative generic lander, ray-marched from 30 signed-distance primitives.
// NOT a real spacecraft design: shape and size are invented for illustration.
// Lander space: metres, x east, y up, z north, origin on the ground under the lander.
// The camera stands LANDER_DIST m north of it, so it sits to the south of the viewer.
// ---------------------------------------------------------------------------
const float LANDER_DIST = 20.0;

float sdBox(vec3 p, vec3 b) {
  vec3 q = abs(p) - b;
  return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0);
}
float sdCapsule(vec3 p, vec3 a, vec3 b, float r) {
  vec3 pa = p - a;
  vec3 ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h) - r;
}
float sdCylY(vec3 p, float r, float hh) {
  vec2 d = abs(vec2(length(p.xz), p.y)) - vec2(r, hh);
  return min(max(d.x, d.y), 0.0) + length(max(d, 0.0));
}
vec3 rotZ(vec3 p, float a) {
  float c = cos(a);
  float s = sin(a);
  return vec3(c * p.x - s * p.y, s * p.x + c * p.y, p.z);
}
vec3 rotX(vec3 p, float a) {
  float c = cos(a);
  float s = sin(a);
  return vec3(p.x, c * p.y - s * p.z, s * p.y + c * p.z);
}
vec2 opU(vec2 a, vec2 b) { return a.x < b.x ? a : b; }

// x = distance, y = material: 1 gold foil, 2 metal, 3 solar cell, 4 white, 5 foot pad.
vec2 landerMap(vec3 p) {
  vec2 d = vec2(sdBox(p - vec3(0.0, 1.9, 0.0), vec3(1.1, 0.75, 1.1)) - 0.05, 1.0);     // 1 body
  d = opU(d, vec2(sdBox(p - vec3(0.0, 2.78, 0.0), vec3(0.85, 0.1, 0.85)), 2.0));       // 2 top deck
  d = opU(d, vec2(sdCylY(p - vec3(0.0, 0.95, 0.0), 0.5, 0.2), 2.0));                  // 3 engine bell
  d = opU(d, vec2(sdCylY(p - vec3(0.0, 0.62, 0.0), 0.3, 0.2), 2.0));                  // 4 engine nozzle
  for (int i = 0; i < 4; i++) {
    float sx = (i & 1) == 0 ? 1.0 : -1.0;
    float sz = (i & 2) == 0 ? 1.0 : -1.0;
    d = opU(d, vec2(sdCapsule(p, vec3(sx * 1.0, 1.5, sz * 1.0), vec3(sx * 2.3, 0.12, sz * 2.3), 0.07), 2.0)); // 5-8 leg
    d = opU(d, vec2(sdCapsule(p, vec3(sx * 1.0, 2.4, sz * 1.0), vec3(sx * 1.7, 0.7, sz * 1.7), 0.05), 2.0));  // 9-12 brace
    d = opU(d, vec2(sdCylY(p - vec3(sx * 2.3, 0.05, sz * 2.3), 0.4, 0.05), 5.0));                             // 13-16 foot
    d = opU(d, vec2(sdBox(p - vec3(sx * 1.2, 2.5, sz * 1.2), vec3(0.14)), 4.0));                              // 17-20 RCS pod
  }
  d = opU(d, vec2(sdCapsule(p, vec3(0.5, 2.88, 0.5), vec3(0.5, 3.6, 0.5), 0.03), 2.0)); // 21 antenna mast
  d = opU(d, vec2(sdCylY(rotZ(p - vec3(0.5, 3.65, 0.5), 0.35), 0.38, 0.03), 4.0));     // 22 dish
  d = opU(d, vec2(sdBox(p - vec3(-0.35, 3.0, -0.35), vec3(0.22, 0.14, 0.22)), 4.0));    // 23 science box
  d = opU(d, vec2(sdBox(p - vec3(0.0, 2.0, 1.17), vec3(0.6, 0.45, 0.03)), 4.0));        // 24 radiator
  // Two deployed solar wings, stood up and tilted toward the Sun-facing side: arm, frame, cells each.
  for (int k = 0; k < 2; k++) {
    float s = k == 0 ? 1.0 : -1.0;
    d = opU(d, vec2(sdCapsule(p, vec3(s * 1.1, 2.4, 0.0), vec3(s * 1.95, 2.95, 0.0), 0.05), 2.0)); // 25,28 arm
    vec3 q = rotX(p - vec3(s * 3.45, 3.1, 0.0), 1.0);
    d = opU(d, vec2(sdBox(q - vec3(0.0, -0.035, 0.0), vec3(1.55, 0.02, 0.95)), 2.0));    // 26,29 frame
    d = opU(d, vec2(sdBox(q, vec3(1.5, 0.03, 0.9)), 3.0));                                // 27,30 cells
  }
  return d;
}

vec3 landerNormal(vec3 p) {
  vec2 e = vec2(0.002, -0.002);
  return normalize(
    e.xyy * landerMap(p + e.xyy).x + e.yyx * landerMap(p + e.yyx).x +
    e.yxy * landerMap(p + e.yxy).x + e.xxx * landerMap(p + e.xxx).x
  );
}

float landerShadow(vec3 p, vec3 l) {
  float res = 1.0;
  float t = 0.04;
  for (int i = 0; i < 28; i++) {
    float h = landerMap(p + l * t).x;
    res = min(res, 10.0 * h / t);
    t += clamp(h, 0.05, 0.6);
    if (res < 0.01 || t > 12.0) break;
  }
  return clamp(res, 0.0, 1.0);
}

// Ray-march the lander. Returns linear rgb in .rgb and 1.0 in .a on a hit, else 0.
vec4 landerColour(vec3 ro, vec3 rd, vec3 sunL) {
  vec3 c = vec3(0.0, 1.9, 0.0);
  vec3 oc = ro - c;
  float b = dot(oc, rd);
  float disc = b * b - (dot(oc, oc) - 5.8 * 5.8);
  if (disc < 0.0) return vec4(0.0);
  float t = max(-b - sqrt(disc), 0.0);
  float tEnd = -b + sqrt(disc);
  float mat = 0.0;
  bool hit = false;
  for (int i = 0; i < 72; i++) {
    vec2 h = landerMap(ro + rd * t);
    if (h.x < 0.0015 * t) { mat = h.y; hit = true; break; }
    t += h.x;
    if (t > tEnd) break;
  }
  if (!hit) return vec4(0.0);
  vec3 p = ro + rd * t;
  vec3 n = landerNormal(p);
  if (dot(n, rd) > 0.0) n = -n;

  vec3 alb = vec3(0.4);
  float spec = 0.15;
  float gloss = 24.0;
  if (mat < 1.5) { alb = vec3(0.78, 0.56, 0.17); spec = 0.55; gloss = 18.0; }
  else if (mat < 2.5) { alb = vec3(0.46, 0.47, 0.5); spec = 0.3; gloss = 30.0; }
  else if (mat < 3.5) {
    float gx = smoothstep(0.03, 0.0, abs(fract(p.x * 1.6) - 0.5) - 0.47);
    float gz = smoothstep(0.03, 0.0, abs(fract(p.z * 2.0) - 0.5) - 0.47);
    alb = mix(vec3(0.03, 0.06, 0.2), vec3(0.28, 0.34, 0.5), max(gx, gz));
    spec = 0.9; gloss = 70.0;
  }
  else if (mat < 4.5) { alb = vec3(0.86); }
  else { alb = vec3(0.33, 0.32, 0.3); spec = 0.05; }

  float sunUp = smoothstep(-0.02, 0.06, sunL.y);
  float ndl = max(dot(n, sunL), 0.0);
  float sh = ndl > 0.0 ? landerShadow(p + n * 0.02, sunL) : 0.0;
  vec3 v = -rd;
  vec3 hv = normalize(sunL + v);
  float sp = pow(max(dot(n, hv), 0.0), gloss) * spec;
  vec3 sunCol = vec3(1.0, 0.97, 0.9) * 1.7;
  // Regolith bounce lights downward faces; faint blue earthshine fills the rest.
  float bounce = max(-n.y, 0.0) * 0.18 * max(sunL.y, 0.0);
  vec3 fill = vec3(0.012, 0.014, 0.02);
  vec3 col = alb * (sunCol * ndl * sh + vec3(bounce)) * sunUp
           + alb * fill
           + sunCol * sp * sh * sunUp;
  // Illustrative sheen so the cells read as a blue panel even when the Sun is low.
  if (mat > 2.5 && mat < 3.5) col += vec3(0.02, 0.04, 0.1) * (0.4 + 0.6 * sunUp);
  return vec4(col, 1.0);
}

// Shadow cast on the ground by the lander (0 = lit, 1 = shaded). Ground is y = 0 in lander space.
float landerGroundShade(vec3 ro, vec3 rd, vec3 sunL) {
  if (rd.y > -0.001 || sunL.y < 0.03) return 0.0;
  float t = -ro.y / rd.y;
  if (t <= 0.0 || t > 80.0) return 0.0;
  vec3 pg = ro + rd * t;
  if (length(pg.xz) > 14.0) return 0.0;
  return 1.0 - landerShadow(pg + vec3(0.0, 0.02, 0.0), sunL);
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

    // Crisp 1.2 px skyline crest hairline so the terrain ridge separates from the dark sky.
    float crest = smoothstep(pxDeg * 1.4, 0.0, abs(elDeg - horDeg));
    vec3 crestCol = vec3(0.62, 0.64, 0.70) * crest * 0.75;

    col = terrainCol * terrainCov + crestCol;
    alpha = max(terrainCov, crest * 0.75);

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

  // Illustrative lander (see landerMap): occludes the terrain overlay and casts a ground shadow.
  float landerHit = 0.0;
  if (uLanderOn > 0.5) {
    vec3 ro = vec3(0.0, uObsHeightM, LANDER_DIST);
    vec3 rdL = vec3(rEast, rUp, rNorth);
    vec3 sunL = normalize(vec3(dot(uSunDir, uSiteEast), dot(uSunDir, uSiteUp), dot(uSunDir, uSiteNorth)));
    vec4 lc = landerColour(ro, rdL, sunL);
    if (lc.a > 0.5) {
      col = lc.rgb;
      alpha = 1.0;
      landerHit = 1.0;
    } else if (alpha > 0.5) {
      col *= 1.0 - 0.7 * landerGroundShade(ro, rdL, sunL);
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
  float tickA = max(refLine, onTick * 0.32) * (1.0 - landerHit);
  vec3 tickCol = vec3(0.75, 0.75, 0.78) * tickA;
  col = mix(col, tickCol + col * (1.0 - tickA), tickA);
  alpha = max(alpha, tickA);

  // Touch uTimeS with zero visual effect so the contract uniform is live.
  col += vec3(0.0) * uTimeS;

  fragColor = emit(col, clamp(alpha, 0.0, 1.0));
}
`;
