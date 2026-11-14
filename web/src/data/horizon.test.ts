import { describe, expect, it } from 'vitest';
import { parseHorizonProfile } from './horizon';

describe('parseHorizonProfile', () => {
  it('parses a CONTRACTS section 4 horizon JSON into typed arrays', () => {
    const raw = {
      format: 1,
      site_id: 'shackleton_rim',
      lander_class: 'medium',
      observer_height_m: 2.0,
      az_step_deg: 0.5,
      n: 4,
      elevation_deg: [-1.2, 0.5, 1.0, -0.3],
      valid: [1, 1, 0, 1],
      partial: true,
      dem: { resolution_m: 20.0 },
    };
    const p = parseHorizonProfile(raw);
    expect(p.siteId).toBe('shackleton_rim');
    expect(p.landerClass).toBe('medium');
    expect(p.observerHeightM).toBe(2.0);
    expect(p.elevationDeg).toBeInstanceOf(Float32Array);
    expect(p.valid).toBeInstanceOf(Uint8Array);
    expect(p.elevationDeg[1]).toBeCloseTo(0.5, 5);
    expect(p.valid[2]).toBe(0);
    expect(p.resolutionM).toBe(20.0);
    expect(p.partial).toBe(true);
  });

  it('rejects unsupported formats', () => {
    expect(() => parseHorizonProfile({ format: 2 })).toThrow(/Unsupported horizon format/);
  });
});
