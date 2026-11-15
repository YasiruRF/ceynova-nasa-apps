import { beforeEach, describe, expect, it } from 'vitest';
import { clearEphemerisCache } from '../core/ephemeris';
import { createHandler } from '../worker/handler';
import { availableSample, createYearLoader } from './ephemerisYears';
import { createScienceStore, type ComputeFn } from './science';
import type { Site } from '../core/types';

// Tiny synthetic annual files: constant physical vectors, sparse knots with cubic padding.
// Exact coverage ends at the calendar boundary, so a missing next year cannot be hidden by padding.
function yearFile(year: number) {
  const start = Date.UTC(year, 0, 1), end = Date.UTC(year + 1, 0, 1), step = (end - start) / 4;
  const count = 7;
  const header = JSON.stringify({ format: 1, year, frame: 'MOON_ME', aberration: 'LT+S', step_s: step / 1000,
    start_utc: new Date(start - step).toISOString(), count, fields: [], kernels: [], generated_utc: '' });
  const padded = header.padEnd(Math.ceil((4 + header.length) / 4) * 4 - 4, ' ');
  const bytes = new Uint8Array(4 + padded.length + count * 28);
  new DataView(bytes.buffer).setUint32(0, padded.length, true);
  bytes.set(new TextEncoder().encode(padded), 4);
  const samples = new Float32Array(bytes.buffer, 4 + padded.length);
  for (let i = 0; i < count; i++) samples.set([1, 0, 0, 1.5e8, 384000, 0, 0], 7 * i);
  return bytes.buffer;
}
const site: Site = { id: 'fixture', name: 'Fixture', latDeg: 0, lonDegEast: 0, tier: 'geometric',
  category: '', coordKind: '', coordSource: 'synthetic', coordNote: '', verified: false };
const startMs = Date.UTC(2026, 11, 31, 23), boundary = Date.UTC(2027, 0, 1), endMs = boundary + 3600000;
const scenario = { siteId: site.id, landerClass: 'medium' as const, startMs, durationMs: endMs - startMs };
const settle = () => new Promise((r) => setTimeout(r, 0));

describe('missing years → real T2.3 worker → science store (no file deletion or requests)', () => {
  beforeEach(() => clearEphemerisCache());
  it('keeps available portions, explicit gaps, independent incomplete metrics, and recovers on retry', async () => {
    let recovered = false, id = 0;
    const loader = createYearLoader(async (year) => year === 2026 || recovered ? yearFile(year) : null);
    const handle = createHandler({ loader });
    const compute: ComputeFn = async (scenario, horizon, marginDeg, observer, body) => {
      const response = await handle({ type: 'intervals', id: ++id, scenario, horizon, marginDeg, ...observer, bodies: [body] });
      if (!response.ok || response.type !== 'intervals') throw Error('fixture computation failed');
      return response.results[body]!;
    };
    const science = createScienceStore({ compute, fetchHorizonJson: async () => null });
    science.setSites([site]); science.scenario(scenario); await settle();
    const partial = science.scenario(scenario)!;
    expect(partial.sunResult.intervals).toHaveLength(1);
    expect(partial.sunResult.gaps).toEqual([{ startMs: boundary, endMs, reason: 'ephemeris_gap' }]);
    expect(partial.metrics.sun).toMatchObject({ status: 'incomplete', values: null,
      coverage: { knownMs: 3600000, missingMs: 3600000 } });
    expect(partial.metrics.combined.status).toBe('incomplete');
    expect(availableSample(startMs)).not.toBeNull();
    expect(availableSample(boundary)).toBeNull(); // exact upper bound is exclusive
    const missingScenario = { ...scenario, startMs: boundary, durationMs: 3600000 };
    expect(science.scenario(missingScenario)!.sunResult).toEqual({ intervals: [],
      gaps: [{ startMs: boundary, endMs, reason: 'ephemeris_gap' }] });
    recovered = true; science.retry(scenario); science.scenario(scenario); await settle();
    expect(science.scenario(scenario)!.sunResult.gaps).toEqual([]);
    expect(science.scenario(scenario)!.metrics.combined.status).toBe('complete');
    expect(availableSample(boundary)).not.toBeNull();
  });
  it('propagates network/corrupt-file errors instead of claiming missing scientific coverage', async () => {
    for (const fetcher of [async () => { throw Error('offline'); }, async () => new ArrayBuffer(2)]) {
      clearEphemerisCache();
      const loader = createYearLoader(fetcher);
      await expect(loader.availableWindow(startMs, endMs)).rejects.toThrow();
      expect(availableSample(startMs)).toBeNull();
    }
  });
});
