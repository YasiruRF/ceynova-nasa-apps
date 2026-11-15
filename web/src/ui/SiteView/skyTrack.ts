/** Pure helpers for the Sun/Earth path overlay in the site sky view. No science here: the
 * az/el points come from core/geometry skyOf; this only projects and splits them for drawing. */

export interface SkyPoint {
  azDeg: number;
  elDeg: number;
}

export interface Projected {
  x: number;
  y: number;
  visible: boolean;
}

export interface PathStrings {
  /** Parts of the path at or above the 0 degree horizontal. */
  above: string;
  /** Parts below it (drawn dashed and dim). */
  below: string;
}

/** Window and spacing of the plotted track: one lunar day, every 6 hours. */
export const TRACK_SPAN_MS = 29.53 * 86_400_000;
export const TRACK_STEP_MS = 6 * 3_600_000;

/**
 * Builds two SVG path strings (above / below the horizontal) from az/el points.
 * `project` returns screen fractions; a run breaks wherever a point is off-view, so no line
 * is drawn through the camera's blind side. Non-finite points also break the run.
 */
export function buildPaths(
  points: readonly SkyPoint[],
  project: (azDeg: number, elDeg: number) => Projected,
  width: number,
  height: number,
): PathStrings {
  const out = { above: '', below: '' };
  let runKey: 'above' | 'below' | null = null;
  let prev: { x: number; y: number } | null = null;

  for (const pt of points) {
    if (!Number.isFinite(pt.azDeg) || !Number.isFinite(pt.elDeg)) {
      runKey = null;
      prev = null;
      continue;
    }
    const pr = project(pt.azDeg, pt.elDeg);
    if (!pr.visible) {
      runKey = null;
      prev = null;
      continue;
    }
    const x = pr.x * width;
    const y = pr.y * height;
    const key = pt.elDeg >= 0 ? 'above' : 'below';
    if (key !== runKey) {
      // Start a new run; reuse the previous point so the two halves meet at the crossing.
      if (prev) out[key] += `M${prev.x.toFixed(1)} ${prev.y.toFixed(1)}L${x.toFixed(1)} ${y.toFixed(1)}`;
      else out[key] += `M${x.toFixed(1)} ${y.toFixed(1)}`;
      runKey = key;
    } else {
      out[key] += `L${x.toFixed(1)} ${y.toFixed(1)}`;
    }
    prev = { x, y };
  }
  return out;
}
