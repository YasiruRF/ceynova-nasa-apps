import { POLAR_INSET_MAX_LAT_DEG } from '../../core/config';

/**
 * 2D companion (T4.6, Part 1 and Part 7): a flat view of the Moon that follows the clock. It shows which
 * parts of a SMOOTH SPHERE the Sun lights, with the sub-solar and sub-Earth points and the sites. Terrain
 * shadows are not part of it, and the view says so. Lunar north is up and east longitude is positive.
 * Pure projection and drawing helpers; the directions come in from core/ephemeris.
 */

const DEG = Math.PI / 180;

export const SMOOTH_SPHERE_LABEL = 'Smooth sphere: terrain shadows are not shown.';

export type Focus = 'moon' | 'sun' | 'earth';
export const FOCUS_LABEL: Record<Focus, string> = { moon: 'Moon centred', sun: 'Sun centred', earth: 'Earth centred' };

export interface LatLon {
  latDeg: number;
  lonDegEast: number;
}

/** True where the Sun is above the horizon of a smooth sphere at this point. */
export function isLit(p: LatLon, sun: LatLon): boolean {
  const a = p.latDeg * DEG;
  const b = sun.latDeg * DEG;
  const dLon = (p.lonDegEast - sun.lonDegEast) * DEG;
  return Math.sin(a) * Math.sin(b) + Math.cos(a) * Math.cos(b) * Math.cos(dLon) > 0;
}

export interface Projected {
  /** -1 to 1, east to the right. */
  x: number;
  /** -1 to 1, north up. */
  y: number;
  /** False on the far side of the disc. */
  visible: boolean;
}

/** Orthographic projection of a point onto the disc seen from `centre`. */
export function project(p: LatLon, centre: LatLon): Projected {
  const lat = p.latDeg * DEG;
  const lat0 = centre.latDeg * DEG;
  const dLon = (p.lonDegEast - centre.lonDegEast) * DEG;
  return {
    x: Math.cos(lat) * Math.sin(dLon),
    y: Math.cos(lat0) * Math.sin(lat) - Math.sin(lat0) * Math.cos(lat) * Math.cos(dLon),
    visible: Math.sin(lat0) * Math.sin(lat) + Math.cos(lat0) * Math.cos(lat) * Math.cos(dLon) > 0,
  };
}

/** Inverse of `project` for a point on the disc; null outside it. */
export function unproject(x: number, y: number, centre: LatLon): LatLon | null {
  const rho = Math.hypot(x, y);
  if (rho > 1) return null;
  const c = Math.asin(rho);
  const lat0 = centre.latDeg * DEG;
  const sinC = Math.sin(c);
  const cosC = Math.cos(c);
  const lat = rho === 0 ? lat0 : Math.asin(cosC * Math.sin(lat0) + (y * sinC * Math.cos(lat0)) / rho);
  const lon = centre.lonDegEast * DEG + Math.atan2(x * sinC, rho * Math.cos(lat0) * cosC - y * Math.sin(lat0) * sinC);
  const lonDeg = (((lon / DEG + 180) % 360) + 360) % 360 - 180;
  return { latDeg: lat / DEG, lonDegEast: Math.round(lonDeg * 1e9) / 1e9 };
}

/** Where the view is centred for each focus. Sun-centred sees the Moon from the Sun's side. */
export function centreFor(focus: Focus, sun: LatLon, earth: LatLon): LatLon {
  return focus === 'sun' ? sun : focus === 'earth' ? earth : { latDeg: 0, lonDegEast: 0 };
}

export interface PolarPoint {
  /** -1 to 1, with longitude 0 at the top and east clockwise as seen from above the pole. */
  x: number;
  y: number;
}

/** Polar inset: distance from the south pole in degrees of latitude, out to POLAR_INSET_MAX_LAT_DEG. */
export function polarProject(p: LatLon): PolarPoint {
  const span = 90 + POLAR_INSET_MAX_LAT_DEG; // degrees of latitude the inset covers, 10 here
  const r = (90 + p.latDeg) / span;
  const a = p.lonDegEast * DEG;
  return { x: r * Math.sin(a), y: r * Math.cos(a) };
}

export const polarInsetWanted = (site: Pick<LatLon, 'latDeg'> | null): boolean =>
  site !== null && site.latDeg <= POLAR_INSET_MAX_LAT_DEG;

export interface CompanionPalette {
  lit: string;
  dark: string;
  line: string;
  text: string;
  sun: string;
  earth: string;
  site: string;
}

export type Ctx = Pick<
  CanvasRenderingContext2D,
  'clearRect' | 'fillRect' | 'beginPath' | 'arc' | 'moveTo' | 'lineTo' | 'stroke' | 'fill' | 'fillText' | 'setLineDash' | 'setTransform' | 'save' | 'restore' | 'clip'
> & { fillStyle: unknown; strokeStyle: unknown; lineWidth: number; font: string; textAlign: unknown; textBaseline: unknown; globalAlpha: number };

export interface Marker {
  at: LatLon;
  kind: 'sun' | 'earth' | 'site' | 'selected';
  label?: string;
}

const CELL = 3;

/** Shaded disc: lit and dark cells on a smooth sphere, a graticule every 30 degrees, then the markers. */
export function drawDisc(ctx: Ctx, size: number, dpr: number, centre: LatLon, sun: LatLon, markers: readonly Marker[], pal: CompanionPalette): void {
  const r = size / 2 - 4;
  const cx = size / 2;
  const cy = size / 2;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, size, size);
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = pal.dark;
  ctx.fillRect(cx - r, cy - r, 2 * r, 2 * r);
  ctx.fillStyle = pal.lit;
  // One rectangle per run of lit cells in a row, slightly taller than the row, so there are no seams.
  for (let py = -r; py < r; py += CELL) {
    let runStart: number | null = null;
    for (let px = -r; px <= r; px += CELL) {
      const ll = px < r ? unproject((px + CELL / 2) / r, -(py + CELL / 2) / r, centre) : null;
      const lit = ll !== null && isLit(ll, sun);
      if (lit && runStart === null) runStart = px;
      if (!lit && runStart !== null) {
        ctx.fillRect(cx + runStart, cy + py, px - runStart, CELL + 0.6);
        runStart = null;
      }
    }
  }
  // Graticule: meridians and parallels every 30 degrees on the visible side.
  ctx.strokeStyle = pal.line;
  ctx.lineWidth = 0.75;
  ctx.globalAlpha = 0.5;
  const trace = (pts: LatLon[]) => {
    let pen = false;
    ctx.beginPath();
    for (const p of pts) {
      const q = project(p, centre);
      if (!q.visible) {
        pen = false;
        continue;
      }
      const X = cx + q.x * r;
      const Y = cy - q.y * r;
      if (pen) ctx.lineTo(X, Y);
      else ctx.moveTo(X, Y);
      pen = true;
    }
    ctx.stroke();
  };
  for (let lon = -180; lon < 180; lon += 30) trace(Array.from({ length: 73 }, (_, i) => ({ latDeg: -90 + i * 2.5, lonDegEast: lon })));
  for (let lat = -60; lat <= 60; lat += 30) trace(Array.from({ length: 145 }, (_, i) => ({ latDeg: lat, lonDegEast: -180 + i * 2.5 })));
  ctx.globalAlpha = 1;
  ctx.restore();

  ctx.strokeStyle = pal.text;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();

  drawMarkers(ctx, markers, (p) => {
    const q = project(p, centre);
    return q.visible ? { x: cx + q.x * r, y: cy - q.y * r } : null;
  }, pal);
}

export function drawMarkers(
  ctx: Ctx,
  markers: readonly Marker[],
  at: (p: LatLon) => { x: number; y: number } | null,
  pal: CompanionPalette,
): void {
  ctx.font = '10px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.setLineDash([]);
  // A dark outline under every mark keeps it readable on both the lit and the dark side.
  const ring = (x: number, y: number, radius: number, color: string, width: number) => {
    ctx.beginPath();
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = width + 2;
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.stroke();
  };
  for (const m of markers) {
    const pt = at(m.at);
    if (!pt) continue;
    if (m.kind === 'sun') {
      // The Sun is a large ring with a dot, Earth a small plain ring, so the two differ without colour.
      ring(pt.x, pt.y, 7, pal.sun, 2);
      ctx.beginPath();
      ctx.fillStyle = pal.sun;
      ctx.arc(pt.x, pt.y, 2, 0, Math.PI * 2);
      ctx.fill();
    } else if (m.kind === 'earth') {
      ring(pt.x, pt.y, 5, pal.earth, 2);
    } else {
      ctx.beginPath();
      ctx.fillStyle = pal.site;
      ctx.arc(pt.x, pt.y, m.kind === 'selected' ? 4 : 2.5, 0, Math.PI * 2);
      ctx.fill();
      ring(pt.x, pt.y, m.kind === 'selected' ? 4 : 2.5, pal.text, 1.25);
      if (m.kind === 'selected') ring(pt.x, pt.y, 9, pal.text, 1.25);
    }
    if (m.label) {
      ctx.fillStyle = pal.text;
      ctx.fillText(m.label, pt.x + 12, pt.y);
    }
  }
}

/** The south polar inset: out to the inset latitude, lit and dark cells, rings at 5 degrees, selected site. */
export function drawPolar(ctx: Ctx, size: number, dpr: number, sun: LatLon, markers: readonly Marker[], pal: CompanionPalette): void {
  const r = size / 2 - 3;
  const cx = size / 2;
  const cy = size / 2;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, size, size);
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = pal.dark;
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = pal.lit;
  const span = 90 + POLAR_INSET_MAX_LAT_DEG;
  for (let py = -r; py < r; py += 2) {
    let runStart: number | null = null;
    for (let px = -r; px <= r; px += 2) {
      const x = (px + 1) / r;
      const y = -(py + 1) / r;
      const rho = Math.hypot(x, y);
      const lit = px < r && rho <= 1 && isLit({ latDeg: -90 + rho * span, lonDegEast: (Math.atan2(x, y) / DEG + 360) % 360 }, sun);
      if (lit && runStart === null) runStart = px;
      if (!lit && runStart !== null) {
        ctx.fillRect(cx + runStart, cy + py, px - runStart, 2.6);
        runStart = null;
      }
    }
  }
  ctx.restore();
  ctx.strokeStyle = pal.line;
  ctx.lineWidth = 0.75;
  for (const d of [5, 10]) {
    ctx.beginPath();
    ctx.arc(cx, cy, (d / span) * r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.strokeStyle = pal.text;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  drawMarkers(ctx, markers, (p) => {
    const q = polarProject(p);
    return Math.hypot(q.x, q.y) <= 1.02 ? { x: cx + q.x * r, y: cy - q.y * r } : null;
  }, pal);
}

/** One line for screen readers and the caption (web/CLAUDE.md rule 6). */
export function summaryLine(focus: Focus, sun: LatLon, earth: LatLon): string {
  const f = (p: LatLon) => `${Math.abs(p.latDeg).toFixed(1)}° ${p.latDeg < 0 ? 'S' : 'N'}, ${p.lonDegEast.toFixed(1)}° E`;
  return `${FOCUS_LABEL[focus]}. The Sun is overhead at ${f(sun)} and Earth is overhead at ${f(earth)}. ${SMOOTH_SPHERE_LABEL}`;
}
