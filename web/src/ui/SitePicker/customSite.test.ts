// @ts-ignore
import * as fs from 'node:fs';
// @ts-ignore
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { MAX_USER_PINS, buildCustomSite, resolveCustomSite } from './customSite';

declare const __dirname: string;
const fixture = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../../../tests/fixtures/horizon_v2_synthetic.json'), 'utf8'));
const ok = (async () => ({ ok: true, status: 200, json: async () => fixture }) as Response) as typeof fetch;
const down = (async () => { throw new TypeError('down'); }) as typeof fetch;

describe('resolveCustomSite', () => {
  it('requests the selected scientific height and rejects a backend class mismatch rather than relabelling it', async () => {
    let query = '';
    const reply = (lander_class: string) => (async (url: string | URL | Request) => {
      query = String(url);
      return { ok: true, status: 200, json: async () => ({ ...fixture, observer_height_m: 5, lander_class }) } as Response;
    }) as typeof fetch;
    const large = await resolveCustomSite({ latDeg: -85, lonDegEast: 30 }, 'http://b', { fetchFn: reply('large') }, 'large');
    expect(query).toContain('height_m=5');
    expect(large.profile?.landerClass).toBe('large');
    expect(large.profile?.observerHeightM).toBe(5);
    const wrong = await resolveCustomSite({ latDeg: -85, lonDegEast: 30 }, 'http://b', { fetchFn: reply('medium') }, 'large');
    expect(wrong.site.tier).toBe('geometric');
    expect(wrong.profile).toBeNull();
    expect(wrong.note).toContain('class does not match');
  });
  it('uses the backend inside the DEM and labels the tier it returned', async () => {
    const r = await resolveCustomSite({ latDeg: -85, lonDegEast: 30 }, 'http://b', { fetchFn: ok });
    expect(r.site.tier).toBe('terrain_20m');
    expect(r.profile?.siteId).toBe('custom');
    expect(r.note).toMatch(/20 m/);
  });
  it('is geometric north of the DEM without calling the backend', async () => {
    let called = false;
    const spy = (async () => ((called = true), ok)) as unknown as typeof fetch;
    const r = await resolveCustomSite({ latDeg: 75, lonDegEast: 0 }, 'http://b', { fetchFn: spy });
    expect(called).toBe(false);
    expect(r.site.tier).toBe('geometric');
    expect(r.profile).toBeNull();
  });
  it('falls back to geometric with a visible label when the backend is down, absent, or times out', async () => {
    const a = await resolveCustomSite({ latDeg: -85, lonDegEast: 30 }, 'http://b', { fetchFn: down });
    expect(a.site.tier).toBe('geometric');
    expect(a.note).toMatch(/Terrain data unavailable/);
    const b = await resolveCustomSite({ latDeg: -85, lonDegEast: 30 }, undefined);
    expect(b.site.tier).toBe('geometric');
    const hang = ((_u: string, init: RequestInit) =>
      new Promise((_res, rej) => init.signal?.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError'))))) as unknown as typeof fetch;
    const c = await resolveCustomSite({ latDeg: -85, lonDegEast: 30 }, 'http://b', { fetchFn: hang, timeoutMs: 15 });
    expect(c.site.tier).toBe('geometric');
    expect(c.profile).toBeNull();
    expect(c.note).toMatch(/did not answer in time/);
  });

  it('supports custom ids and labels for user-placed pins up to the limit', async () => {
    expect(MAX_USER_PINS).toBe(5);
    const pin = buildCustomSite({ latDeg: 12.34, lonDegEast: -45.67 }, 'geometric', 'user-pin-1', 'Pin 1');
    expect(pin.id).toBe('user-pin-1');
    expect(pin.name).toBe('Pin 1');
    expect(pin.coordSource).toBe('Pinned by you');
    const r = await resolveCustomSite({ latDeg: -85, lonDegEast: 30 }, 'http://b', { fetchFn: ok, id: 'user-pin-2', name: 'Pin 2' });
    expect(r.site.id).toBe('user-pin-2');
    expect(r.profile?.siteId).toBe('user-pin-2');
  });
});
