import { describe, expect, it } from 'vitest';
import { clearanceDeg, horizonElevationAt } from './horizon';

// Four samples at 90 degree spacing: north 1, east 3, south 5, west 7 degrees.
const h = { azStepDeg: 90, n: 4, elevationDeg: new Float32Array([1, 3, 5, 7]), valid: new Uint8Array([1, 1, 1, 1]) };

describe('horizonElevationAt', () => {
  it('returns the sample at an exact azimuth', () => {
    expect(horizonElevationAt(h, 0)).toBe(1);
    expect(horizonElevationAt(h, 180)).toBe(5);
  });
  it('interpolates between neighbouring samples', () => {
    expect(horizonElevationAt(h, 45)).toBeCloseTo(2);
    expect(horizonElevationAt(h, 135)).toBeCloseTo(4);
  });
  it('wraps from the last sample to the first across north', () => {
    expect(horizonElevationAt(h, 315)).toBeCloseTo(4); // between west 7 and north 1
    expect(horizonElevationAt(h, 360)).toBe(1);
    expect(horizonElevationAt(h, -90)).toBe(7);
  });
  it('is unknown, never zero, next to an invalid sample', () => {
    const bad = { ...h, valid: new Uint8Array([1, 0, 1, 1]) };
    expect(horizonElevationAt(bad, 90)).toBeNull();
    expect(horizonElevationAt(bad, 45)).toBeNull();
    expect(horizonElevationAt(bad, 135)).toBeNull();
    expect(horizonElevationAt(bad, 200)).not.toBeNull();
  });
  it('is unknown for a non-finite azimuth', () => {
    expect(horizonElevationAt(h, NaN)).toBeNull();
  });
});

describe('clearanceDeg', () => {
  it('is elevation minus the horizon, negative when below it', () => {
    expect(clearanceDeg(2, 0, h)).toBe(1);
    expect(clearanceDeg(0.5, 0, h)).toBe(-0.5);
  });
  it('is null where the horizon is unknown', () => {
    expect(clearanceDeg(2, 90, { ...h, valid: new Uint8Array([1, 0, 1, 1]) })).toBeNull();
  });
});
