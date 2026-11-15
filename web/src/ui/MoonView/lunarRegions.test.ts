import { describe, expect, it } from 'vitest';
import { LUNAR_REGIONS, POLAR_LAT_DEG, classifyLunarRegion } from './lunarRegions';

describe('classifyLunarRegion', () => {
  it('marks high northern latitudes as North Pole', () => {
    expect(classifyLunarRegion(90, 0)).toBe('north_pole');
    expect(classifyLunarRegion(POLAR_LAT_DEG, 145)).toBe('north_pole');
  });

  it('marks high southern latitudes as South Pole', () => {
    expect(classifyLunarRegion(-90, 0)).toBe('south_pole');
    expect(classifyLunarRegion(-POLAR_LAT_DEG, -120)).toBe('south_pole');
  });

  it('divides non-polar latitudes at ±90° longitude into Nearside and Farside', () => {
    expect(classifyLunarRegion(0, 0)).toBe('nearside');
    expect(classifyLunarRegion(23.5, -89.9)).toBe('nearside');
    expect(classifyLunarRegion(-40, 90)).toBe('nearside');
    expect(classifyLunarRegion(0, 90.1)).toBe('farside');
    expect(classifyLunarRegion(0, -90.1)).toBe('farside');
    expect(classifyLunarRegion(15, 180)).toBe('farside');
    expect(classifyLunarRegion(-15, 270)).toBe('nearside'); // 270° E === -90°
  });

  it('has metadata for every region', () => {
    for (const id of ['north_pole', 'south_pole', 'nearside', 'farside'] as const) {
      expect(LUNAR_REGIONS[id].label.length).toBeGreaterThan(0);
      expect(LUNAR_REGIONS[id].summary.length).toBeGreaterThan(0);
    }
  });
});
