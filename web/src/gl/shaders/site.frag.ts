import { HEADER } from './chunks';

/**
 * First-person site sky view overlay (CONTRACTS section 8, T4.2).
 *
 * Drawn over the Sun and Earth discs in linear light:
 * - Below the horizon elevation `horDeg` (sampled from the 720x1 RG16F texture), the
 *   opaque terrain silhouette occludes any body or corona behind the skyline, so the
 *   3D view and the validated numbers use the exact same profile.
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
uniform float uMarginDeg;
uniform float uTimeS;
uniform sampler2D uHorizon;

out vec4 fragColor;

const float PI = 3.14159265358979;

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
    // Opaque terrain silhouette below horDeg (occludes Sun/Earth discs behind the ridge).
    float terrainCov = smoothstep(horDeg + pxDeg * 0.75, horDeg - pxDeg * 0.75, elDeg);
    float depthFade = smoothstep(horDeg - 18.0, horDeg, elDeg);
    vec3 terrainCol = mix(vec3(0.006, 0.006, 0.008), vec3(0.018, 0.018, 0.024), depthFade);

    // Subtle 1.2 px skyline crest hairline.
    float crest = smoothstep(pxDeg * 1.4, 0.0, abs(elDeg - horDeg));
    vec3 crestCol = vec3(0.45, 0.45, 0.48) * crest * 0.55;

    col = terrainCol * terrainCov + crestCol;
    alpha = max(terrainCov, crest * 0.55);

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

  // Convert angular tick width to approximate pixel width using cos(el).
  float pxAz = pxDeg / max(cos(radians(elDeg)), 0.1);
  if (az90 < pxAz * 0.9) tickH = 2.6;
  else if (az45 < pxAz * 0.8) tickH = 1.9;
  else if (az15 < pxAz * 0.7) tickH = 1.2;
  else if (az5 < pxAz * 0.6) tickH = 0.65;

  float onTick = step(0.001, tickH) * smoothstep(tickH + pxDeg, tickH, abs(elDeg));
  float tickA = max(refLine, onTick * 0.32);
  // Keep compass ticks subtly visible over both sky and dark terrain.
  vec3 tickCol = vec3(0.75, 0.75, 0.78) * tickA;
  col = mix(col, tickCol + col * (1.0 - tickA), tickA);
  alpha = max(alpha, tickA);

  // Touch uTimeS with zero visual effect so the contract uniform is live.
  col += vec3(0.0) * uTimeS;

  fragColor = vec4(col, clamp(alpha, 0.0, 1.0));
}
`;
