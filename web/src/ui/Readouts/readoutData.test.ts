import { describe, expect, it } from 'vitest';
import type { EphemerisSample } from '../../core/types';
import { computeReadout, formatAz, formatSigned } from './readoutData';

// Site on the equator at longitude 0: up is +x, east is +y, north is +z (CONTRACTS section 1).
const site = { latDeg: 0, lonDegEast: 0 };
const flat = { azStepDeg: 90, n: 4, elevationDeg: new Float32Array(4), valid: new Uint8Array([1, 1, 1, 1]) };
const R = 1737.4;

const sample = (sunUnit: [number, number, number], earthKm: [number, number, number]): EphemerisSample => ({
  sunUnit,
  sunDistKm: 1.5e8,
  earthKm,
});

describe('computeReadout', () => {
  it('reads a Sun straight overhead as clear with clearance equal to elevation on a flat horizon', () => {
    const r = computeReadout(sample([1, 0, 0], [4e5, 0, 0]), site, 0, flat, 0.25);
    expect(r.sun.elDeg).toBeGreaterThan(89);
    // Upper limb (CONTRACTS section 1): clearance is elevation plus the Sun's angular radius, about 0.266 degrees.
    expect(r.sun.clearanceDeg! - r.sun.elDeg).toBeCloseTo(0.2657, 3);
    expect(r.sun.state).toBe('clear');
    expect(r.earth.state).toBe('clear');
  });
  it('reads a body on the far side as blocked', () => {
    const r = computeReadout(sample([-1, 0, 0], [-4e5, 0, 0]), site, 0, flat, 0.25);
    expect(r.sun.elDeg).toBeLessThan(-80);
    expect(r.sun.state).toBe('blocked');
    expect(r.earth.state).toBe('blocked');
  });
  it('subtracts the terrain horizon at the body azimuth', () => {
    // Sun due north and a few degrees up; the north horizon is 3 degrees.
    const up = Math.sin((5 * Math.PI) / 180);
    const north = Math.cos((5 * Math.PI) / 180);
    const hill = { ...flat, elevationDeg: new Float32Array([3, 0, 0, 0]) };
    const r = computeReadout(sample([up, 0, north], [4e5, 0, 0]), { latDeg: 0, lonDegEast: 0 }, 0, hill, 0.25);
    expect(r.sun.azDeg).toBeCloseTo(0, 3);
    expect(r.sun.clearanceDeg! - (r.sun.elDeg - 3)).toBeCloseTo(0.2657, 2);
    expect(R).toBeGreaterThan(0);
  });
  it('is unknown, not clear, where the horizon has no sample', () => {
    const gap = { ...flat, valid: new Uint8Array([0, 0, 0, 0]) };
    const r = computeReadout(sample([1, 0, 0], [4e5, 0, 0]), site, 0, gap, 0.25);
    expect(r.sun.clearanceDeg).toBeNull();
    expect(r.sun.state).toBe('unknown');
  });
});

describe('formatting', () => {
  it('uses one decimal and a true minus sign', () => {
    expect(formatSigned(1.64)).toBe('+1.6°');
    expect(formatSigned(-0.04)).toBe('−0.0°');
    expect(formatAz(276.879)).toBe('276.9°');
  });
});
