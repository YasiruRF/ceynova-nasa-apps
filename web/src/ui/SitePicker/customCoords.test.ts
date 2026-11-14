import { describe, expect, it } from 'vitest';
import { normaliseLon, parseCoords, splitPaste } from './customCoords';

describe('parseCoords', () => {
  it('reads signed decimals as east-positive', () => {
    const r = parseCoords('-89.54', '129.2');
    expect(r.ok && r.coords).toEqual({ latDeg: -89.54, lonDegEast: 129.2 });
  });
  it('reads hemisphere letters, W being negative east', () => {
    const r = parseCoords('89.54 S', '50.8°W');
    expect(r.ok && r.coords).toEqual({ latDeg: -89.54, lonDegEast: -50.8 });
  });
  it('accepts the Unicode minus', () => {
    expect(parseCoords('−85', '10').ok).toBe(true);
  });
  it('rejects out-of-range and mixed signs', () => {
    expect(parseCoords('91', '0').ok).toBe(false);
    expect(parseCoords('-85 S', '0').ok).toBe(false);
    expect(parseCoords('0', '400').ok).toBe(false);
    expect(parseCoords('abc', '0').ok).toBe(false);
    expect(parseCoords('85 E', '0').ok).toBe(false);
  });
  it('warns within 0.05 degrees of a pole and not beyond', () => {
    const near = parseCoords('-89.96', '0');
    const far = parseCoords('-89.9', '0');
    expect(near.ok && near.poleWarning).toBe(true);
    expect(far.ok && far.poleWarning).toBe(false);
    const pole = parseCoords('90', '0');
    expect(pole.ok && pole.poleWarning).toBe(true);
  });
  it('folds east longitude into -180..180', () => {
    expect(normaliseLon(350)).toBe(-10);
    expect(normaliseLon(-190)).toBe(170);
  });
});

describe('splitPaste', () => {
  it('splits comma, space and lettered pairs', () => {
    expect(splitPaste('-89.54, 129.2')).toEqual({ lat: '-89.54', lon: '129.2' });
    expect(splitPaste('89.54 S 129.2 E')).toEqual({ lat: '89.54 S', lon: '129.2 E' });
  });
  it('returns null for anything but two numbers', () => {
    expect(splitPaste('-89.54')).toBeNull();
    expect(splitPaste('1 2 3')).toBeNull();
  });
});
