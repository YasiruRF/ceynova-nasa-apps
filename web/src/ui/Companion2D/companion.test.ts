import { describe, expect, it } from 'vitest';
import {
  FOCUS_LABEL, SMOOTH_SPHERE_LABEL, centreFor, drawDisc, drawPolar, isLit, polarInsetWanted, polarProject, project, summaryLine, unproject,
  type CompanionPalette, type Ctx,
} from './companion';

const pal: CompanionPalette = { lit: '#eee', dark: '#111', line: '#444', text: '#ddd', sun: '#f90', earth: '#3bf', site: '#fff' };

describe('lighting on a smooth sphere', () => {
  const sun = { latDeg: 0, lonDegEast: 0 };
  it('lights the sub-solar point and not its antipode', () => {
    expect(isLit({ latDeg: 0, lonDegEast: 0 }, sun)).toBe(true);
    expect(isLit({ latDeg: 0, lonDegEast: 180 }, sun)).toBe(false);
    expect(isLit({ latDeg: 0, lonDegEast: 89 }, sun)).toBe(true);
    expect(isLit({ latDeg: 0, lonDegEast: 91 }, sun)).toBe(false);
  });
  it('lights the pole nearest a sun that sits north of the equator', () => {
    const north = { latDeg: 10, lonDegEast: 0 };
    expect(isLit({ latDeg: 89, lonDegEast: 123 }, north)).toBe(true);
    expect(isLit({ latDeg: -89, lonDegEast: 123 }, north)).toBe(false);
  });
});

describe('orthographic projection', () => {
  const centre = { latDeg: 20, lonDegEast: 30 };
  it('puts the centre at the middle and the north pole above it', () => {
    const c = project(centre, centre);
    expect(c.x).toBeCloseTo(0);
    expect(c.y).toBeCloseTo(0);
    expect(project({ latDeg: 90, lonDegEast: 0 }, { latDeg: 0, lonDegEast: 0 }).y).toBeCloseTo(1);
  });
  it('puts east on the right and hides the far side', () => {
    expect(project({ latDeg: 0, lonDegEast: 40 }, { latDeg: 0, lonDegEast: 0 }).x).toBeGreaterThan(0);
    expect(project({ latDeg: 0, lonDegEast: 180 }, { latDeg: 0, lonDegEast: 0 }).visible).toBe(false);
  });
  it.each([
    [{ latDeg: -80, lonDegEast: 10 }, { latDeg: -45, lonDegEast: 0 }],
    [{ latDeg: 12.5, lonDegEast: -70 }, { latDeg: 0, lonDegEast: -40 }],
    [{ latDeg: 0, lonDegEast: 25 }, { latDeg: 60, lonDegEast: 20 }],
  ])('unproject undoes project for %j seen from %j', (p, centre) => {
    const q = project(p, centre);
    expect(q.visible).toBe(true);
    const back = unproject(q.x, q.y, centre)!;
    expect(back.latDeg).toBeCloseTo(p.latDeg, 6);
    expect(back.lonDegEast).toBeCloseTo(p.lonDegEast, 6);
  });
  it('has no point outside the disc', () => {
    expect(unproject(1.1, 0, centre)).toBeNull();
  });
});

describe('focus', () => {
  const sun = { latDeg: 1, lonDegEast: 100 };
  const earth = { latDeg: -2, lonDegEast: 5 };
  it('centres on the Sun, on Earth, or on the near side', () => {
    expect(centreFor('sun', sun, earth)).toBe(sun);
    expect(centreFor('earth', sun, earth)).toBe(earth);
    expect(centreFor('moon', sun, earth)).toEqual({ latDeg: 0, lonDegEast: 0 });
  });
  it('sees a fully lit disc when centred on the Sun, and a partly lit one from Earth', () => {
    expect(isLit(unproject(0.9, 0, sun)!, sun)).toBe(true);
    expect(isLit(unproject(0, 0.95, sun)!, sun)).toBe(true);
    const lit = [unproject(0.8, 0, earth)!, unproject(-0.8, 0, earth)!].map((p) => isLit(p, sun));
    expect(lit.some(Boolean)).toBe(true);
    expect(lit.every(Boolean)).toBe(false);
  });
});

describe('south polar inset', () => {
  it('appears only for a site at or south of 80 degrees', () => {
    expect(polarInsetWanted(null)).toBe(false);
    expect(polarInsetWanted({ latDeg: -79.9 })).toBe(false);
    expect(polarInsetWanted({ latDeg: -80 })).toBe(true);
    expect(polarInsetWanted({ latDeg: -89.8 })).toBe(true);
    expect(polarInsetWanted({ latDeg: 20 })).toBe(false);
  });
  it('puts the pole at the centre, longitude 0 at the top and the inset edge at radius 1', () => {
    expect(polarProject({ latDeg: -90, lonDegEast: 40 })).toEqual({ x: 0, y: 0 });
    const top = polarProject({ latDeg: -85, lonDegEast: 0 });
    expect(top.x).toBeCloseTo(0);
    expect(top.y).toBeCloseTo(0.5);
    const east = polarProject({ latDeg: -80, lonDegEast: 90 });
    expect(east.x).toBeCloseTo(1);
    expect(east.y).toBeCloseTo(0);
  });
});

function recorder(): Ctx & { ops: string[] } {
  const ops: string[] = [];
  const f = (n: string) => () => void ops.push(n);
  return {
    ops, fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textAlign: '', textBaseline: '', globalAlpha: 1,
    clearRect: f('clear'), fillRect: f('fillRect'), beginPath: f('begin'), arc: f('arc'), moveTo: f('move'), lineTo: f('line'),
    stroke: f('stroke'), fill: f('fill'), fillText: (t: string) => void ops.push(`text:${t}`), setLineDash: f('dash'),
    setTransform: f('transform'), save: f('save'), restore: f('restore'), clip: f('clip'),
  };
}

describe('drawing', () => {
  it('draws the disc with lit cells and a labelled marker without throwing', () => {
    const c = recorder();
    drawDisc(c, 200, 1, { latDeg: 0, lonDegEast: 0 }, { latDeg: 0, lonDegEast: 0 }, [{ at: { latDeg: 0, lonDegEast: 10 }, kind: 'selected', label: 'Site' }], pal);
    expect(c.ops.filter((o) => o === 'fillRect').length).toBeGreaterThan(30);
    expect(c.ops).toContain('text:Site');
  });
  it('skips a marker on the far side', () => {
    const c = recorder();
    drawDisc(c, 200, 1, { latDeg: 0, lonDegEast: 0 }, { latDeg: 0, lonDegEast: 0 }, [{ at: { latDeg: 0, lonDegEast: 170 }, kind: 'site', label: 'Hidden' }], pal);
    expect(c.ops).not.toContain('text:Hidden');
  });
  it('draws the polar inset', () => {
    const c = recorder();
    drawPolar(c, 120, 1, { latDeg: 0, lonDegEast: 0 }, [{ at: { latDeg: -89.8, lonDegEast: -156 }, kind: 'selected', label: 'Site' }], pal);
    expect(c.ops.filter((o) => o === 'fillRect').length).toBeGreaterThan(20);
  });
});

describe('text alternatives', () => {
  it('names the focus, both overhead points and that terrain shadows are not shown', () => {
    const s = summaryLine('earth', { latDeg: 1.5, lonDegEast: 100.2 }, { latDeg: -2.1, lonDegEast: 5 });
    expect(s).toContain(FOCUS_LABEL.earth);
    expect(s).toContain('1.5° N, 100.2° E');
    expect(s).toContain('2.1° S');
    expect(s).toContain(SMOOTH_SPHERE_LABEL);
    expect(SMOOTH_SPHERE_LABEL).toMatch(/terrain shadows are not shown/);
    expect(s.toLowerCase()).not.toContain('sunlit');
  });
});
