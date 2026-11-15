import type { Camera } from '../../gl/bodies';
import { dot, normalize, type Vec3 } from '../../gl/math';
import { unitFromLatLon } from '../../gl/scenes/moon';

export const POLAR_LAT_DEG = 70;

export type LunarRegionId = 'north_pole' | 'south_pole' | 'nearside' | 'farside';

export interface LunarRegionInfo {
  id: LunarRegionId;
  label: string;
  range: string;
  summary: string;
}

export const LUNAR_REGIONS: Record<LunarRegionId, LunarRegionInfo> = {
  north_pole: {
    id: 'north_pole',
    label: 'North Pole',
    range: '70° N – 90° N',
    summary: 'Polar region with low Sun angles and permanently shadowed crater floors.',
  },
  south_pole: {
    id: 'south_pole',
    label: 'South Pole',
    range: '70° S – 90° S',
    summary: 'Polar region with high-illumination ridges and shadowed basins targeted by Artemis.',
  },
  nearside: {
    id: 'nearside',
    label: 'Nearside',
    range: '90° W – 90° E',
    summary: 'Earth-facing hemisphere; direct line of sight to Earth is generally available.',
  },
  farside: {
    id: 'farside',
    label: 'Farside',
    range: '90° E – 180° – 90° W',
    summary: 'Hemisphere facing away from Earth; Earth stays below the local horizon.',
  },
};

/** Classify a MOON_ME surface point into North Pole, South Pole, Nearside, or Farside. */
export function classifyLunarRegion(latDeg: number, lonDegEast: number): LunarRegionId {
  if (latDeg >= POLAR_LAT_DEG) return 'north_pole';
  if (latDeg <= -POLAR_LAT_DEG) return 'south_pole';
  const lon = ((((lonDegEast + 180) % 360) + 360) % 360) - 180;
  return Math.abs(lon) <= 90 ? 'nearside' : 'farside';
}

function projectPoint(p: Vec3, cam: Camera, w: number, h: number, aspect: number): { x: number; y: number } | null {
  const rx = p[0] - cam.pos[0];
  const ry = p[1] - cam.pos[1];
  const rz = p[2] - cam.pos[2];
  const z = rx * cam.forward[0] + ry * cam.forward[1] + rz * cam.forward[2];
  if (z <= 0.01) return null;
  const nx = (rx * cam.right[0] + ry * cam.right[1] + rz * cam.right[2]) / (z * cam.tanHalfFov * aspect);
  const ny = (rx * cam.up[0] + ry * cam.up[1] + rz * cam.up[2]) / (z * cam.tanHalfFov);
  return { x: ((nx + 1) / 2) * w, y: ((1 - ny) / 2) * h };
}

function sampleRing(latDeg: number, lonStart: number, lonEnd: number, stepDeg = 4): Vec3[] {
  const pts: Vec3[] = [];
  const dir = lonEnd >= lonStart ? 1 : -1;
  const steps = Math.max(1, Math.round(Math.abs(lonEnd - lonStart) / stepDeg));
  for (let i = 0; i <= steps; i++) {
    pts.push(unitFromLatLon(latDeg, lonStart + dir * (Math.abs(lonEnd - lonStart) * (i / steps))));
  }
  return pts;
}

function sampleMeridian(lonDeg: number, latStart: number, latEnd: number, stepDeg = 4): Vec3[] {
  const pts: Vec3[] = [];
  const dir = latEnd >= latStart ? 1 : -1;
  const steps = Math.max(1, Math.round(Math.abs(latEnd - latStart) / stepDeg));
  for (let i = 0; i <= steps; i++) {
    pts.push(unitFromLatLon(latStart + dir * (Math.abs(latEnd - latStart) * (i / steps)), lonDeg));
  }
  return pts;
}

function regionBoundaryPoints(id: LunarRegionId): Vec3[] {
  switch (id) {
    case 'north_pole':
      return sampleRing(POLAR_LAT_DEG, 0, 360, 5);
    case 'south_pole':
      return sampleRing(-POLAR_LAT_DEG, 0, 360, 5);
    case 'nearside':
      return [
        ...sampleRing(-POLAR_LAT_DEG, -90, 90, 5),
        ...sampleMeridian(90, -POLAR_LAT_DEG, POLAR_LAT_DEG, 5),
        ...sampleRing(POLAR_LAT_DEG, 90, -90, 5),
        ...sampleMeridian(-90, POLAR_LAT_DEG, -POLAR_LAT_DEG, 5),
      ];
    case 'farside':
      return [
        ...sampleRing(-POLAR_LAT_DEG, 90, 270, 5),
        ...sampleMeridian(270, -POLAR_LAT_DEG, POLAR_LAT_DEG, 5),
        ...sampleRing(POLAR_LAT_DEG, 270, 90, 5),
        ...sampleMeridian(90, POLAR_LAT_DEG, -POLAR_LAT_DEG, 5),
      ];
  }
}

/**
 * 2D canvas overlay for the Moon-scale view: draws the subtle polar circles (±70°),
 * Nearside/Farside dividing meridians (±90°), North/South Pole spin-axis markers,
 * and a light surface highlight over the currently hovered lunar segment.
 */
export class LunarRegionsOverlay {
  private ctx: CanvasRenderingContext2D | null;
  private w = 0;
  private h = 0;
  private dpr = 1;

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d');
  }

  private fit(w: number, h: number) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (w === this.w && h === this.h && dpr === this.dpr) return;
    this.w = w;
    this.h = h;
    this.dpr = dpr;
    this.canvas.width = Math.max(1, Math.round(w * dpr));
    this.canvas.height = Math.max(1, Math.round(h * dpr));
  }

  clear(): void {
    this.ctx?.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  draw(cam: Camera, cssW: number, cssH: number, hovered: LunarRegionId | null, alpha = 1): void {
    const ctx = this.ctx;
    if (!ctx) return;
    if (alpha <= 0.01 || cssW <= 0 || cssH <= 0) {
      this.clear();
      return;
    }
    this.fit(cssW, cssH);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    const aspect = cssW / cssH;
    const camDist = Math.hypot(cam.pos[0], cam.pos[1], cam.pos[2]) || 1;
    const camDir: Vec3 = [cam.pos[0] / camDist, cam.pos[1] / camDist, cam.pos[2] / camDist];
    const limbDot = 1 / camDist;
    const limbSin = Math.sqrt(Math.max(0, 1 - limbDot * limbDot));

    const isFront = (p: Vec3) => dot(p, camDir) >= limbDot - 1e-4;

    const clampToLimb = (p: Vec3): Vec3 => {
      const d = dot(p, camDir);
      if (d >= limbDot) return p;
      const perp: Vec3 = [p[0] - d * camDir[0], p[1] - d * camDir[1], p[2] - d * camDir[2]];
      const mag = Math.hypot(perp[0], perp[1], perp[2]);
      const t = mag > 1e-5 ? [perp[0] / mag, perp[1] / mag, perp[2] / mag] : normalize(cam.right);
      return [
        limbDot * camDir[0] + limbSin * t[0],
        limbDot * camDir[1] + limbSin * t[1],
        limbDot * camDir[2] + limbSin * t[2],
      ];
    };

    // 1. Lightly highlight the hovered segment by projecting its front-clamped boundary.
    if (hovered) {
      const pts = regionBoundaryPoints(hovered);
      ctx.save();
      ctx.beginPath();
      let started = false;
      for (const raw of pts) {
        const sc = projectPoint(clampToLimb(raw), cam, cssW, cssH, aspect);
        if (!sc) continue;
        if (!started) {
          ctx.moveTo(sc.x, sc.y);
          started = true;
        } else {
          ctx.lineTo(sc.x, sc.y);
        }
      }
      if (started) {
        ctx.closePath();
        ctx.fillStyle = `rgba(255, 255, 255, ${(0.085 * alpha).toFixed(3)})`;
        ctx.fill();
      }
      ctx.restore();
    }

    // 2. Draw polar rings (±70°) and Nearside/Farside dividing meridians (±90°).
    const strokeCurve = (pts: Vec3[], highlight: boolean) => {
      ctx.save();
      ctx.strokeStyle = highlight
        ? `rgba(255, 255, 255, ${(0.55 * alpha).toFixed(3)})`
        : `rgba(255, 255, 255, ${(0.16 * alpha).toFixed(3)})`;
      ctx.lineWidth = highlight ? 1.3 : 1;
      ctx.setLineDash(highlight ? [4, 3] : [3, 5]);
      ctx.beginPath();
      let pen = false;
      for (const p of pts) {
        if (!isFront(p)) {
          pen = false;
          continue;
        }
        const sc = projectPoint(p, cam, cssW, cssH, aspect);
        if (!sc) {
          pen = false;
          continue;
        }
        if (!pen) {
          ctx.moveTo(sc.x, sc.y);
          pen = true;
        } else {
          ctx.lineTo(sc.x, sc.y);
        }
      }
      ctx.stroke();
      ctx.restore();
    };

    const northHi = hovered === 'north_pole' || hovered === 'nearside' || hovered === 'farside';
    const southHi = hovered === 'south_pole' || hovered === 'nearside' || hovered === 'farside';
    const meridianHi = hovered === 'nearside' || hovered === 'farside';

    strokeCurve(sampleRing(POLAR_LAT_DEG, 0, 360, 4), northHi);
    strokeCurve(sampleRing(-POLAR_LAT_DEG, 0, 360, 4), southHi);
    strokeCurve(sampleMeridian(90, -POLAR_LAT_DEG, POLAR_LAT_DEG, 4), meridianHi);
    strokeCurve(sampleMeridian(-90, -POLAR_LAT_DEG, POLAR_LAT_DEG, 4), meridianHi);

    // 3. Spin-axis ticks & labels for North Pole and South Pole so they stay clear from any angle.
    const drawPole = (sign: 1 | -1, label: string, active: boolean) => {
      const base: Vec3 = [0, 0, sign * 1.0];
      const tip: Vec3 = [0, 0, sign * 1.18];
      const a = projectPoint(isFront(base) ? base : [0, 0, sign * 1.02], cam, cssW, cssH, aspect);
      const b = projectPoint(tip, cam, cssW, cssH, aspect);
      if (!a || !b) return;
      ctx.save();
      ctx.strokeStyle = `rgba(255, 255, 255, ${((active ? 0.85 : 0.42) * alpha).toFixed(3)})`;
      ctx.lineWidth = active ? 1.25 : 1;
      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();

      // Small diamond marker at the spin-axis tip
      ctx.setLineDash([]);
      ctx.fillStyle = `rgba(255, 255, 255, ${((active ? 0.95 : 0.65) * alpha).toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y - 3.5);
      ctx.lineTo(b.x + 3.5, b.y);
      ctx.lineTo(b.x, b.y + 3.5);
      ctx.lineTo(b.x - 3.5, b.y);
      ctx.closePath();
      ctx.fill();

      // Label
      ctx.font = '500 10px "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = sign > 0 ? 'bottom' : 'top';
      ctx.fillStyle = `rgba(255, 255, 255, ${((active ? 0.95 : 0.68) * alpha).toFixed(3)})`;
      ctx.fillText(label, b.x, b.y + (sign > 0 ? -7 : 7));
      ctx.restore();
    };

    drawPole(1, 'NORTH POLE · 90° N', hovered === 'north_pole');
    drawPole(-1, 'SOUTH POLE · 90° S', hovered === 'south_pole');
  }
}
