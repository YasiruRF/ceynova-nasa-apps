import { describe, it, expect } from 'vitest';
import { insideTerrainCoverage, nearPole, parseLatLon, parsePastedPair, poleWarning } from './coords';

describe('custom coordinate input (T3.9, Part05)', () => {
  it('accepts the pasted example from Part05 with a Unicode minus', () => {
    expect(parsePastedPair('−85.3, 31.2')).toEqual({ ok: true, latDeg: -85.3, lonDegEast: 31.2 });
  });

  it('accepts other separators, ASCII minus, degree signs and extra spaces', () => {
    for (const text of ['-85.3 31.2', '-85.3;31.2', '  -85.3° ,  31.2°  ', '–85.3,31.2']) {
      expect(parsePastedPair(text)).toEqual({ ok: true, latDeg: -85.3, lonDegEast: 31.2 });
    }
  });

  it('accepts the range edges and rejects values outside them', () => {
    expect(parseLatLon('-90', '180')).toMatchObject({ ok: true });
    expect(parseLatLon('90', '-180')).toMatchObject({ ok: true });
    expect(parseLatLon('-90.01', '0')).toMatchObject({ ok: false });
    expect(parseLatLon('0', '180.5')).toMatchObject({ ok: false });
    expect(parseLatLon('0', '200')).toMatchObject({ ok: false }); // 0..360 is not accepted: east-positive -180..180
  });

  it('rejects text it cannot read instead of guessing', () => {
    for (const text of ['85.3 S, 31.2 E', 'abc', '', '-85.3', '1, 2, 3', '1e2, 3', '--5, 3']) {
      expect(parsePastedPair(text).ok).toBe(false);
    }
  });

  it('warns within 0.05 degrees of either pole', () => {
    expect(nearPole(-89.95)).toBe(true);
    expect(nearPole(-89.9499)).toBe(false);
    expect(nearPole(90)).toBe(true);
    expect(poleWarning(-89.97, 12)).toContain('12° E');
    expect(poleWarning(-85, 12)).toBeNull();
  });

  it('treats only 80 to 90 degrees south as terrain coverage', () => {
    expect(insideTerrainCoverage(-80)).toBe(true);
    expect(insideTerrainCoverage(-89.9)).toBe(true);
    expect(insideTerrainCoverage(-79.99)).toBe(false);
    expect(insideTerrainCoverage(89.9)).toBe(false); // north pole: geometric (Part05)
  });
});
