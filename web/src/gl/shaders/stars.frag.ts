import { COMMON, HEADER } from './chunks';

/**
 * Background stars, drawn first so the bodies cover them.
 *
 * Illustrative: a procedural scatter, not a star catalogue. Stars are fixed in MOON_ME directions, so they
 * turn with the camera. Two lattices give a faint dense layer and a sparse brighter one. Brightness stays
 * below 1.0 so the bloom pass (threshold 1.0) never picks them up. The output is premultiplied with alpha equal to
 * its brightness, so it shows on the transparent scene buffer and any body drawn afterwards covers it.
 */
export const STARS_FRAG = `${HEADER}
${COMMON}

out vec4 fragColor;

// One lattice of stars: N cells per radian-ish unit, keep = share of cells that hold a star, peak = brightness.
vec3 layer(vec3 rd, float n, float keep, float peak) {
  vec3 p = rd * n;
  vec3 cell = floor(p);
  if (hash13(cell) > keep) return vec3(0.0);
  // The star sits well inside its cell, so no neighbour lookup is needed and nothing is cut at a cell edge.
  vec3 c = cell + 0.25 + 0.5 * vec3(hash13(cell + 17.1), hash13(cell + 43.7), hash13(cell + 71.3));
  float d = length(p - c) / n;                        // angular distance, radians
  float mag = hash13(cell + 5.5);                     // 0..1 brightness class
  float r = max(pixelAngle() * 1.5, 0.0008 + 0.0014 * mag * mag);
  float a = smoothstep(r, 0.0, d);
  vec3 tint = mix(vec3(0.75, 0.85, 1.0), vec3(1.0, 0.90, 0.78), hash13(cell + 9.9));
  return tint * a * peak * (0.25 + 0.75 * mag * mag);
}

void main() {
  vec3 rd = viewRay();
  vec3 col = layer(rd, 34.0, 0.45, 0.80) + layer(rd, 80.0, 0.35, 0.55);
  col = min(col * 2.0, vec3(0.9));
  // The scene buffer starts fully transparent, so a star must carry coverage (alpha) or the canvas drops it.
  fragColor = vec4(col, max(col.r, max(col.g, col.b)));
}
`;
