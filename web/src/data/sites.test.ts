import { describe, expect, it } from 'vitest';
import catalogue from '../../../data/sites.json';
import { SitesError, parseSites } from './sites';

const entry = {
  id: 'x', name: 'X', category: 'custom', lat_deg: -10, lon_deg_east: 20, coord_kind: 'target',
  coord_source: 'test', coord_note: 'note', tier: 'geometric', frame: 'MOON_ME', verified: false,
};

describe('parseSites', () => {
  it('reads the committed catalogue: 27 pins, ids unique, every one terrain-aware (T5.11)', () => {
    const sites = parseSites(catalogue);
    expect(sites).toHaveLength(27);
    expect(new Set(sites.map((s) => s.id)).size).toBe(27);
    expect(sites.filter((s) => s.tier === 'terrain_60m')).toHaveLength(17);
    expect(sites.map((s) => s.id)).toEqual((catalogue as Array<{ id: string }>).map((c) => c.id));
  });

  it('maps snake_case to the Site type without changing values', () => {
    const [s] = parseSites([entry]);
    expect(s).toEqual({
      id: 'x', name: 'X', latDeg: -10, lonDegEast: 20, tier: 'geometric', category: 'custom',
      coordKind: 'target', coordSource: 'test', coordNote: 'note', verified: false, dateLandedUtc: null,
    });
    expect(parseSites([{ ...entry, date_landed_utc: '2019-01-03' }])[0].dateLandedUtc).toBe('2019-01-03');
  });

  it('rejects a missing field, a bad latitude, a wrong frame, an unknown tier and a repeated id', () => {
    expect(() => parseSites([{ ...entry, name: undefined }])).toThrow(SitesError);
    expect(() => parseSites([{ ...entry, lat_deg: 91 }])).toThrow(SitesError);
    expect(() => parseSites([{ ...entry, frame: 'J2000' }])).toThrow(SitesError);
    expect(() => parseSites([{ ...entry, tier: 'best' }])).toThrow(SitesError);
    expect(() => parseSites([entry, entry])).toThrow(SitesError);
    expect(() => parseSites({})).toThrow(SitesError);
  });

  it('treats verified as false unless it is exactly true', () => {
    expect(parseSites([{ ...entry, verified: 'yes' }])[0].verified).toBe(false);
  });
});
