import { sampleAt } from '../../core/ephemeris';
import {
  MOON_RADIUS_KM, directionTrails, earthOrbitTangent, earthTrack, moonOrbitRing, pointAt, sampleWindow,
  type Sampler, type Trail, type V3,
} from '../../core/trails';
import type { Camera } from '../../gl/bodies';

const DAY_MS = 86_400_000;
const MOON_VIEW_RING = 2.4; // Moon radii: the ring the Sun and Earth directions are drawn on
const EARTH_WORLD_RADIUS = 6371 / MOON_RADIUS_KM;
const TANGENT_HALF = 330;

const safeSample: Sampler = (t) => {
  try {
    return sampleAt(t);
  } catch {
    return null; // outside the loaded years: draw nothing there
  }
};

interface Palette { sun: string; earth: string; moon: string; text: string }

/**
 * Travel lines, in the style of NASA's Eyes on the Solar System: thin orbit trails that are bright and solid
 * where a body has been, dashed and fainter where it is going, with a marker where it is now. A 2D overlay
 * projected with the scene's own camera, so it follows every orbit, zoom and fly-to. Lines behind the Moon or
 * Earth are hidden. Sun and Earth come from the ephemeris; the Moon's orbit ring is schematic (see core/trails).
 */
export class TravelLines {
  private ctx: CanvasRenderingContext2D | null;
  private pal: Palette;
  private startMs = NaN;
  private endMs = NaN;
  private dir: ReturnType<typeof directionTrails> | null = null;
  private earth: Trail | null = null;
  private ring: { nowMs: number; trail: Trail } | null = null;
  private tangent: { nowMs: number; trail: Trail } | null = null;
  private w = 0;
  private h = 0;
  private dpr = 1;

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d');
    const css = getComputedStyle(document.documentElement);
    const v = (n: string, f: string) => css.getPropertyValue(n).trim() || f;
    this.pal = { sun: v('--data-sun', '#f59e0b'), earth: v('--data-earth', '#38bdf8'), moon: v('--text-primary', '#ffffff'), text: v('--text-data', '#ffffff') };
  }

  private fit(w: number, h: number) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (w === this.w && h === this.h && dpr === this.dpr) return;
    this.w = w; this.h = h; this.dpr = dpr;
    this.canvas.width = Math.max(1, Math.round(w * dpr));
    this.canvas.height = Math.max(1, Math.round(h * dpr));
  }

  /** Rebuilds the stored trails when the clock window changes. */
  sync(startMs: number, endMs: number): void {
    if (startMs === this.startMs && endMs === this.endMs) return;
    this.startMs = startMs; this.endMs = endMs;
    const step = Math.max(3 * 3_600_000, (endMs - startMs) / 160);
    const series = sampleWindow(startMs, endMs, step, safeSample);
    this.dir = series.length > 1 ? directionTrails(series, MOON_VIEW_RING) : null;
    this.earth = series.length > 1 ? earthTrack(series) : null;
    this.ring = null;
    this.tangent = null;
  }

  clear(): void {
    this.ctx?.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  /** `mix` is 0 at Moon scale and 1 at system scale. */
  draw(
    cam: Camera,
    cssW: number,
    cssH: number,
    nowMs: number,
    mix: number,
    opts: { showPaths?: boolean; showSystemBodies?: boolean } = {},
  ): void {
    const showPaths = opts.showPaths ?? true;
    const showSystemBodies = opts.showSystemBodies ?? true;
    const ctx = this.ctx;
    if (!ctx) return;
    this.fit(cssW, cssH);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);
    const now = safeSample(nowMs);
    if (!now || !this.dir || !this.earth) return;
    const aspect = cssW / cssH;
    const E: V3 = [now.earthKm[0] / MOON_RADIUS_KM, now.earthKm[1] / MOON_RADIUS_KM, now.earthKm[2] / MOON_RADIUS_KM];
    const bodyScale = 1 + 5 * mix;
    const spheres: Array<{ c: V3; r: number }> = [{ c: [0, 0, 0], r: bodyScale }, { c: E, r: EARTH_WORLD_RADIUS * bodyScale }];

    const project = (p: V3): { x: number; y: number } | null => {
      const rx = p[0] - cam.pos[0], ry = p[1] - cam.pos[1], rz = p[2] - cam.pos[2];
      const z = rx * cam.forward[0] + ry * cam.forward[1] + rz * cam.forward[2];
      if (z <= 0.01) return null;
      const nx = (rx * cam.right[0] + ry * cam.right[1] + rz * cam.right[2]) / (z * cam.tanHalfFov * aspect);
      const ny = (rx * cam.up[0] + ry * cam.up[1] + rz * cam.up[2]) / (z * cam.tanHalfFov);
      return { x: ((nx + 1) / 2) * cssW, y: ((1 - ny) / 2) * cssH };
    };
    // A point is hidden when a body sits between the camera and it.
    const hidden = (p: V3): boolean => {
      const d: V3 = [p[0] - cam.pos[0], p[1] - cam.pos[1], p[2] - cam.pos[2]];
      const dd = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
      for (const s of spheres) {
        const f: V3 = [cam.pos[0] - s.c[0], cam.pos[1] - s.c[1], cam.pos[2] - s.c[2]];
        const b = f[0] * d[0] + f[1] * d[1] + f[2] * d[2];
        const c = f[0] * f[0] + f[1] * f[1] + f[2] * f[2] - s.r * s.r;
        const disc = b * b - dd * c;
        if (disc <= 0) continue;
        const t = (-b - Math.sqrt(disc)) / dd;
        if (t > 0 && t < 0.999) return true;
      }
      return false;
    };

    const stroke = (t: Trail, color: string, alpha: number, width = 1.4) => {
      if (alpha < 0.02 || t.points.length < 2) return;
      const first = t.timesMs[0];
      for (let i = 0; i + 1 < t.points.length; i++) {
        const a = project(t.points[i]), b = project(t.points[i + 1]);
        if (!a || !b || hidden(t.points[i]) || hidden(t.points[i + 1])) continue;
        const tm = (t.timesMs[i] + t.timesMs[i + 1]) / 2;
        const past = tm <= nowMs;
        // Bright at the body, fading with age; the future is dashed and fainter.
        const age = past ? Math.max(0, Math.min(1, (tm - first) / Math.max(1, nowMs - first))) : 1 - Math.min(1, (tm - nowMs) / Math.max(1, t.timesMs[t.timesMs.length - 1] - nowMs));
        ctx.globalAlpha = alpha * (past ? 0.12 + 0.88 * age : 0.12 + 0.3 * age);
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.setLineDash(past ? [] : [3, 5]);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      ctx.setLineDash([]);
    };
    const marker = (p: V3 | null, color: string, label: string, alpha: number, occlude = true) => {
      if (!p || alpha < 0.05 || (occlude && hidden(p))) return;
      const s = project(p);
      if (!s) return;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = color;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(s.x, s.y, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(s.x, s.y, 8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.font = '11px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillStyle = this.pal.text;
      ctx.fillText(label, s.x + 13, s.y + 4);
    };

    const beacon = (p: V3 | null, color: string, label: string, alpha: number) => {
      if (!p || alpha < 0.05) return;
      const s = project(p);
      if (!s) return;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.shadowColor = color;
      ctx.shadowBlur = 14;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(s.x, s.y, 13, 0, Math.PI * 2);
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.globalAlpha = alpha * 0.45;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(s.x, s.y, 20, 0, Math.PI * 2);
      ctx.stroke();
      // Subtle crosshair ticks around the outer halo.
      ctx.globalAlpha = alpha * 0.75;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        ctx.beginPath();
        ctx.moveTo(s.x + dx * 16, s.y + dy * 16);
        ctx.lineTo(s.x + dx * 23, s.y + dy * 23);
        ctx.stroke();
      }
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(s.x, s.y, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = '600 11px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillStyle = this.pal.text;
      ctx.fillText(label, s.x + 25, s.y + 4);
      ctx.restore();
    };

    const moonA = 1 - mix;
    const sysA = mix;
    if (showPaths && moonA > 0.02) {
      stroke(this.dir.sun, this.pal.sun, moonA);
      stroke(this.dir.earth, this.pal.earth, moonA);
      marker(pointAt(this.dir.sun, nowMs), this.pal.sun, 'SUN', moonA);
      marker(pointAt(this.dir.earth, nowMs), this.pal.earth, 'EARTH', moonA);
    }
    if (sysA > 0.02) {
      if (showPaths) {
        if (!this.ring || Math.abs(this.ring.nowMs - nowMs) > 12 * 3_600_000) {
          this.ring = { nowMs, trail: moonOrbitRing(now.earthKm, nowMs, nowMs - 14 * DAY_MS, nowMs + 14 * DAY_MS, 3 * 3_600_000) };
        }
        if (!this.tangent || Math.abs(this.tangent.nowMs - nowMs) > 12 * 3_600_000) {
          this.tangent = { nowMs, trail: earthOrbitTangent(now.earthKm, now.sunUnit, nowMs, TANGENT_HALF) };
        }
        stroke(this.ring.trail, this.pal.moon, sysA);
        stroke(this.earth, this.pal.earth, sysA, 1.8);
        stroke(this.tangent.trail, this.pal.earth, sysA * 0.8, 1);
        // The Sun is far off the frame: a line toward it, labelled as off scale.
        const toSun: V3 = [now.sunUnit[0] * 300, now.sunUnit[1] * 300, now.sunUnit[2] * 300];
        stroke({ points: [[0, 0, 0], toSun], timesMs: [nowMs + 1, nowMs + 2] }, this.pal.sun, sysA * 0.9, 1.2);
        marker(toSun, this.pal.sun, 'TO THE SUN (OFF SCALE)', sysA);
      }
      if (showSystemBodies) {
        beacon([0, 0, 0], this.pal.moon, 'MOON', sysA);
        beacon(E, this.pal.earth, 'EARTH', sysA);
      } else if (showPaths) {
        // The bodies themselves are the markers' targets, so their centres are not hidden by their own surface.
        marker([0, 0, 0], this.pal.moon, 'MOON', sysA, false);
        marker(E, this.pal.earth, 'EARTH', sysA, false);
      }
    }
    ctx.globalAlpha = 1;
  }
}
