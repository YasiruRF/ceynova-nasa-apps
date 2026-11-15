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

/**
 * Both tracks are sampled over 31 days (longer than either period) and then trimmed by
 * `closeLoop`, so each path is one full cycle that meets its own start. Sun: about 29.53 d (a
 * lunar day). Earth: about 27.2 d (its libration loop; not 29.5, which overshoots).
 */
export const TRACK_SPAN_MS = 31 * 86_400_000;
/** Sampling step. 2 h keeps the nearest return point within about half a degree for the Sun. */
export const TRACK_STEP_MS = 2 * 3_600_000;
/** Closure is only searched at or after 25 days, so the start itself never matches. */
export const MIN_LOOP_SAMPLES = Math.round((25 * 86_400_000) / TRACK_STEP_MS);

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

const wrap180 = (d: number): number => ((((d + 180) % 360) + 360) % 360) - 180;

function skyDistDeg(a: SkyPoint, b: SkyPoint): number {
  const dEl = a.elDeg - b.elDeg;
  const dAz = wrap180(a.azDeg - b.azDeg) * Math.cos(((a.elDeg + b.elDeg) / 2) * (Math.PI / 180));
  return Math.hypot(dEl, dAz);
}

/**
 * Trims a track to one full cycle: finds the sample (at or after `minCount`) that lies closest
 * to the first point, keeps everything up to it, and appends the first point again so the
 * drawn path is a closed loop. The joining segment is as short as the 6 h sampling allows
 * (a fraction of a degree), so it hides no real motion. Returns the input unchanged
 * when no later sample is usable.
 */
export function closeLoop(points: readonly SkyPoint[], minCount = MIN_LOOP_SAMPLES): SkyPoint[] {
  const first = points[0];
  if (!first || !Number.isFinite(first.azDeg) || !Number.isFinite(first.elDeg)) return [...points];
  let best = -1;
  let bestD = Infinity;
  for (let i = minCount; i < points.length; i++) {
    const p = points[i];
    if (!Number.isFinite(p.azDeg) || !Number.isFinite(p.elDeg)) continue;
    const d = skyDistDeg(first, p);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  if (best < 0) return [...points];
  return [...points.slice(0, best + 1), first];
}
