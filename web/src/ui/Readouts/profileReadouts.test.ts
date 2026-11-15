import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createClock } from '../../core/clock';
import { MARGIN_DEG } from '../../core/config';
import { createGeometricHorizon, resolveObserverAltitudeM } from '../../core/observer';
import { clearance, visState } from '../../core/visibility';
import { clearanceSeries, skyAt } from '../../data/science';
import { availableSample } from '../../data/ephemerisYears';
import type { EphemerisSample, HorizonProfile, Site } from '../../core/types';
import { Readouts } from './Readouts';
import { readoutForProfile } from './readoutData';

vi.mock('../../data/ephemerisYears', () => ({ availableSample: vi.fn() }));
const site: Site = { id: 'fixture', name: 'Fixture', latDeg: 0, lonDegEast: 0, tier: 'terrain_20m',
  category: '', coordKind: '', coordSource: 'synthetic', coordNote: '', verified: false };
const sample: EphemerisSample = { sunUnit: [Math.sin(5 * Math.PI / 180), 0, Math.cos(5 * Math.PI / 180)],
  sunDistKm: 1.5e8, earthKm: [40000, 0, 384000] };
const profile = { ...createGeometricHorizon(site, 'large', 5), groundElevationM: -1500, resolutionM: 20,
  n: 4, azStepDeg: 90, elevationDeg: new Float32Array([4, 0, 0, 0]), valid: new Uint8Array([1, 0, 1, 1]), partial: true };

describe('shared Moon/Site Sky numerical readouts', () => {
  beforeEach(() => { vi.mocked(availableSample).mockReturnValue(sample); });
  it('agrees with the interval/chart geometry, upper limb, exact-knot validity and actual-tier classifier', () => {
    const readout = readoutForProfile(sample, site, profile);
    expect(resolveObserverAltitudeM(site, profile, 5)).toBe(-1495);
    for (const body of ['sun', 'earth'] as const) {
      const sky = skyAt(body, profile, () => sample)(0)!;
      const series = clearanceSeries(body, profile, 0, 10000, 10000, () => sample);
      expect(readout[body].azDeg).toBe(sky.azDeg);
      expect(readout[body].elDeg).toBe(sky.elDeg);
      expect(readout[body].clearanceDeg).toBe(clearance(sky, profile));
      expect(readout[body].state).toBe(visState(clearance(sky, profile), MARGIN_DEG.terrain_20m));
      expect(series.clearanceDeg[0]).toBeCloseTo(readout[body].clearanceDeg!, 5);
    }
    expect(readout.sun.azDeg).toBe(0);
    expect(readout.sun.clearanceDeg).not.toBeNull(); // Invalid zero-weight neighbour must not erase the exact knot.
    expect(() => readoutForProfile(sample, { ...site, latDeg: 1 }, profile)).toThrow(/matching horizon/);
  });
  it('uses geometric margin even when the catalogue advertises terrain, and never silently falls back while loading', () => {
    const clock = createClock({ windowStartMs: 0, windowEndMs: 10000, tMs: 1000 });
    try {
      const render = (horizon: HorizonProfile | null, ephemerisReady = true) => renderToStaticMarkup(
        createElement(Readouts, { clock, site, horizon, ephemerisReady }));
      const geometric = { ...profile, ...createGeometricHorizon(site, 'large', 5) };
      const markup = render(geometric);
      expect(markup).toContain(`Margin ${MARGIN_DEG.geometric}`);
      expect(markup).not.toContain(`Margin ${MARGIN_DEG.terrain_20m}`);
      expect(render(null)).toContain('Loading readouts');
      expect(render(profile, false)).toContain('Loading readouts');
      vi.mocked(availableSample).mockReturnValue(null);
      expect(render(profile)).toContain('data unavailable at the current time');
      expect(render(profile)).not.toContain('Loading readouts');
      vi.mocked(availableSample).mockImplementation(() => { throw Error('corrupt fixture'); });
      expect(() => render(profile)).not.toThrow();
      expect(render(profile)).toContain('Readout failed: corrupt fixture');
      expect(render(profile)).not.toContain('Loading readouts');
    } finally { clock.dispose(); }
  });
});
