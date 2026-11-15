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

/** Sun track window: one lunar day (synodic month), sampled every 6 hours. */
export const TRACK_SPAN_MS = 29.53 * 86_400_000;
/**
 * Earth track window: Earth's libration loop repeats in about 27.2 days (the nodal period),
 * so a 29.5-day window would overshoot and draw a stray tail. Measured at Apollo 11 the ends
 * are 0.8 degrees apart over 27.21 d against 11 degrees over 29.53 d. The loop is a drifting
 * rosette, not an exact circle, so a small gap remains and is not hidden.
 */
export const EARTH_TRACK_SPAN_MS = 27.21 * 86_400_000;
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
  let prevEl = 0;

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
      if (prev && runKey) {
        // Cross the horizontal: split the segment at elevation 0 so the solid half stays solid
        // and the dashed half starts exactly there (no gap at the crossing).
        const f = prevEl / (prevEl - pt.elDeg);
        const cx = prev.x + (x - prev.x) * f;
        const cy = prev.y + (y - prev.y) * f;
        out[runKey] += `L${cx.toFixed(1)} ${cy.toFixed(1)}`;
        out[key] += `M${cx.toFixed(1)} ${cy.toFixed(1)}L${x.toFixed(1)} ${y.toFixed(1)}`;
      } else {
        out[key] += `M${x.toFixed(1)} ${y.toFixed(1)}`;
      }
      runKey = key;
    } else {
      out[key] += `L${x.toFixed(1)} ${y.toFixed(1)}`;
    }
    prev = { x, y };
    prevEl = pt.elDeg;
  }
  return out;
}
