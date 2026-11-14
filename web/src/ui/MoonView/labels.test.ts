import { describe, expect, it } from 'vitest';
import { TIER_LABEL, coordSourceTag, formatLat, formatLonEast, formatUtc, shortName } from './labels';

describe('Moon view labels', () => {
  it('names the tier on every badge, and says flat horizon for geometric', () => {
    expect(TIER_LABEL.geometric).toContain('flat horizon');
    expect(TIER_LABEL.terrain_20m).toContain('Terrain-aware');
  });

  it('uses none of the banned words', () => {
    const all = Object.values(TIER_LABEL).join(' ').toLowerCase();
    for (const w of ['sunlit', 'power available', 'communication', 'best', 'safe']) expect(all).not.toContain(w);
  });

  it('shortens a name by dropping the trailing bracket', () => {
    expect(shortName('Shackleton rim (representative point)')).toBe('Shackleton rim');
    expect(shortName('IM-1 Odysseus')).toBe('IM-1 Odysseus');
  });

  it('tags project-picked points as derived and only nasa.gov sources as NASA data', () => {
    expect(coordSourceTag({ coordKind: 'representative', coordSource: 'https://pgda.gsfc.nasa.gov/products/78' })).toBe('derived');
    expect(coordSourceTag({ coordKind: 'touchdown', coordSource: 'https://www.nasa.gov/x' })).toBe('nasa');
    expect(coordSourceTag({ coordKind: 'touchdown', coordSource: 'https://example.org/notnasa.gov.html' })).toBeNull();
    expect(coordSourceTag({ coordKind: 'touchdown', coordSource: 'Li et al. 2021' })).toBeNull();
  });

  it('formats coordinates and time', () => {
    expect(formatLat(-89.77978)).toBe('89.780° S');
    expect(formatLat(0.67416)).toBe('0.674° N');
    expect(formatLonEast(-156.36202)).toBe('-156.362° E');
    expect(formatUtc(Date.UTC(2026, 10, 14, 9, 5))).toBe('2026-11-14 09:05 UTC');
  });
});
