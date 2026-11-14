// @ts-ignore
import * as fs from 'node:fs';
// @ts-ignore
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { fetchCustomHorizon, tierFromResolution } from './backendClient';

declare const __dirname: string;
const fixture = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../../tests/fixtures/horizon_v2_synthetic.json'), 'utf8'));
const req = { latDeg: -85, lonDegEast: 30, heightM: 2 };

const reply = (status: number, body: unknown): typeof fetch =>
  (async () => ({ ok: status === 200, status, json: async () => body }) as Response) as typeof fetch;

describe('fetchCustomHorizon', () => {
  it('returns the profile and the tier of the DEM actually used', async () => {
    const r = await fetchCustomHorizon('http://b/', req, { fetchFn: reply(200, fixture) });
    expect(r.ok && r.tier).toBe('terrain_20m');
    expect(r.ok && r.profile.resolutionM).toBe(20);
  });
  it('takes the 80 m tier from an 80 m reply', async () => {
    const doc = { ...fixture, dem: { ...fixture.dem, resolution_m: 80 } };
    const r = await fetchCustomHorizon('http://b', req, { fetchFn: reply(200, doc) });
    expect(r.ok && r.tier).toBe('terrain_80m');
  });
  it('builds the query from the contract and trims the base URL', async () => {
    let url = '';
    const fetchFn = (async (u: string) => ((url = u), { ok: true, status: 200, json: async () => fixture }) as Response) as unknown as typeof fetch;
    await fetchCustomHorizon('http://b///', req, { fetchFn });
    expect(url).toBe('http://b/horizon?lat=-85&lon=30&height_m=2&max_range_km=150&az_step_deg=0.5');
  });
  it('is unavailable, never an exception, when nothing is configured', async () => {
    const r = await fetchCustomHorizon(undefined, req);
    expect(r).toMatchObject({ ok: false, reason: 'not_configured' });
  });
  it.each([
    [422, { error: 'outside_dem', detail: 'x' }, 'outside_dem'],
    [400, { error: 'bad_parameters' }, 'bad_parameters'],
    [503, { error: 'busy' }, 'busy'],
    [500, { error: 'surprise' }, 'network'],
  ])('maps HTTP %i to a failure', async (status, body, reason) => {
    const r = await fetchCustomHorizon('http://b', req, { fetchFn: reply(status, body) });
    expect(r).toMatchObject({ ok: false, reason });
  });
  it('survives a non-JSON error body and a network error', async () => {
    const html = (async () => ({ ok: false, status: 502, json: async () => { throw new Error('html'); } }) as unknown as Response) as typeof fetch;
    expect(await fetchCustomHorizon('http://b', req, { fetchFn: html })).toMatchObject({ ok: false, reason: 'network' });
    const down = (async () => { throw new TypeError('down'); }) as typeof fetch;
    expect(await fetchCustomHorizon('http://b', req, { fetchFn: down })).toMatchObject({ ok: false, reason: 'network' });
  });
  it('times out', async () => {
    const hang = ((_u: string, init: RequestInit) =>
      new Promise((_res, rej) => init.signal?.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError'))))) as unknown as typeof fetch;
    expect(await fetchCustomHorizon('http://b', req, { fetchFn: hang, timeoutMs: 20 })).toMatchObject({ ok: false, reason: 'timeout' });
  });
  it('rejects legacy, wrong-point and unknown-resolution replies', async () => {
    expect(await fetchCustomHorizon('http://b', req, { fetchFn: reply(200, { ...fixture, format: 1 }) })).toMatchObject({ ok: false, reason: 'invalid' });
    expect(await fetchCustomHorizon('http://b', { ...req, latDeg: -84 }, { fetchFn: reply(200, fixture) })).toMatchObject({ ok: false, reason: 'invalid' });
    const odd = { ...fixture, dem: { ...fixture.dem, resolution_m: 30 } };
    expect(await fetchCustomHorizon('http://b', req, { fetchFn: reply(200, odd) })).toMatchObject({ ok: false, reason: 'invalid' });
  });
  it('rejects a negative height without calling the service', async () => {
    expect(await fetchCustomHorizon('http://b', { ...req, heightM: -1 }, { fetchFn: reply(200, fixture) })).toMatchObject({ ok: false, reason: 'bad_parameters' });
  });
});

describe('tierFromResolution', () => {
  it('maps only the two shipped DEM products', () => {
    expect(tierFromResolution(20)).toBe('terrain_20m');
    expect(tierFromResolution(80)).toBe('terrain_80m');
    expect(tierFromResolution(null)).toBeNull();
    expect(tierFromResolution(5)).toBeNull();
  });
});
