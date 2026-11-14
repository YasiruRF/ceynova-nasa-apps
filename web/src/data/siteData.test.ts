import { describe, it, expect } from 'vitest';
// @ts-ignore node types are not part of the web stack; Vitest runs in Node
import * as fs from 'node:fs';
// @ts-ignore
import * as path from 'node:path';
import type { HorizonProfile, Site } from '../core/types';
import { fetchCustomHorizon, type BackendResult } from './backendClient';
import { flatHorizon, HorizonFormatError, parseHorizonJson } from './horizonJson';
import { loadCuratedHorizon, loadSites, type FetchFn } from './sites';
import { resolveHorizon, tierOf, type ResolveDeps } from './siteHorizon';

declare const __dirname: string;
const dataDir = path.resolve(__dirname, '../../../data');
const readJson = (rel: string) => JSON.parse(fs.readFileSync(path.join(dataDir, rel), 'utf8'));

/** A fake fetch that serves the real files under /data and answers 404 otherwise. */
const fileFetch: FetchFn = async (url) => {
  const rel = url.replace(/^\/data\//, '');
  const p = path.join(dataDir, rel);
  if (!url.startsWith('/data/') || !fs.existsSync(p)) return new Response('', { status: 404 });
  return new Response(fs.readFileSync(p, 'utf8'), { status: 200 });
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe('sites.json and horizon files (T3.9)', () => {
  it('loads all curated sites with their tiers', async () => {
    const sites = await loadSites(fileFetch);
    expect(sites.length).toBe(readJson('sites.json').length);
    const shack = sites.find((s) => s.id === 'shackleton_rim')!;
    expect(shack.tier).toBe('terrain_20m');
    expect(shack.latDeg).toBeCloseTo(-89.77978, 5);
    expect(sites.some((s) => s.tier === 'geometric')).toBe(true);
  });

  it('parses every real horizon file as a 20 m terrain profile', async () => {
    for (const f of fs.readdirSync(path.join(dataDir, 'horizon'))) {
      const p = parseHorizonJson(readJson(`horizon/${f}`));
      expect(p.n).toBe(720);
      expect(p.elevationDeg.length).toBe(720);
      expect(tierOf(p)).toBe('terrain_20m');
    }
  });

  it('rejects malformed horizon JSON instead of patching it', () => {
    const good = readJson('horizon/shackleton_rim_medium.json');
    expect(() => parseHorizonJson({ ...good, n: 719 })).toThrow(HorizonFormatError);
    expect(() => parseHorizonJson({ ...good, elevation_deg: good.elevation_deg.slice(1) })).toThrow(HorizonFormatError);
    expect(() => parseHorizonJson({ ...good, valid: good.valid.map(() => null) })).toThrow(HorizonFormatError);
    expect(() => parseHorizonJson({ ...good, az_direction: 'counterclockwise' })).toThrow(HorizonFormatError);
    expect(() => parseHorizonJson({ ...good, dem: null })).toThrow(HorizonFormatError);
  });

  it('a curated file must be for the site and class asked for', async () => {
    await expect(loadCuratedHorizon('shackleton_rim', 'medium', fileFetch)).resolves.toMatchObject({ siteId: 'shackleton_rim' });
    await expect(loadCuratedHorizon('shackleton_rim', 'small', fileFetch)).rejects.toThrow('HTTP 404');
  });
});

describe('backend client (T3.9, CONTRACTS section 5)', () => {
  const good = { ...readJson('horizon/shackleton_rim_medium.json'), resolution_m: 80 };

  it('returns an 80 m profile for a good reply, with the right query', async () => {
    let asked = '';
    const r = await fetchCustomHorizon(-85.3, 31.2, 2, 'medium', {
      baseUrl: 'http://b.test/', fetchFn: async (url) => { asked = url; return json(good); },
    });
    expect(r.ok && tierOf(r.profile)).toBe('terrain_80m');
    expect(asked).toBe('http://b.test/horizon?lat=-85.3&lon=31.2&height_m=2&max_range_km=150&az_step_deg=0.5');
  });

  it('turns every failure into a reason and never throws', async () => {
    const cases: [FetchFn, string][] = [
      [async () => json({ error: 'outside_dem', detail: '' }, 422), 'outside_dem'],
      [async () => json({ error: 'busy' }, 503), 'busy'],
      [async () => json({ error: 'bad_parameters' }, 400), 'bad_parameters'],
      [async () => new Response('Not Found', { status: 404 }), 'http_error'], // today's backend: /horizon not built yet
      [async () => new Response('<html>', { status: 200 }), 'bad_reply'],
      [async () => json({ ...good, n: 3 }), 'bad_reply'],
      [async () => { throw new TypeError('Failed to fetch'); }, 'network'],
    ];
    for (const [fetchFn, reason] of cases) {
      const r = await fetchCustomHorizon(-85, 31, 2, 'medium', { baseUrl: 'http://b.test', fetchFn });
      expect(r).toMatchObject({ ok: false, reason });
    }
    expect(await fetchCustomHorizon(-85, 31, 2, 'medium', { baseUrl: '' })).toMatchObject({ ok: false, reason: 'no_backend_url' });
  });

  it('gives up after the timeout', async () => {
    const hang: FetchFn = (_url, init) =>
      new Promise((_res, rej) => init?.signal?.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError'))));
    const r = await fetchCustomHorizon(-85, 31, 2, 'medium', { baseUrl: 'http://b.test', fetchFn: hang, timeoutMs: 20 });
    expect(r).toMatchObject({ ok: false, reason: 'timeout' });
  });
});

describe('resolveHorizon: the tier badge always matches what was computed (T3.9 done-when)', () => {
  const site = (id: string, tier: Site['tier'], latDeg = -89.5): Site => ({
    id, name: id, latDeg, lonDegEast: 10, tier, category: 'x', coordKind: 'x', coordSource: 'x', coordNote: '', verified: false,
  });
  const terrain = (resolutionM: number | null): HorizonProfile => ({ ...flatHorizon('s', 'medium', 2), resolutionM });
  const deps = (over: Partial<ResolveDeps> = {}): ResolveDeps => ({
    loadCurated: async () => terrain(20),
    fetchCustom: async () => ({ ok: true, profile: terrain(80) }),
    ...over,
  });
  const check = (r: Awaited<ReturnType<typeof resolveHorizon>>) => {
    // The invariant: the badge's tier is exactly the tier of the profile handed on.
    expect(r.tier).toBe(tierOf(r.horizon));
    return r;
  };

  it('curated terrain site with its file: terrain 20 m, no fallback', async () => {
    const r = check(await resolveHorizon({ kind: 'curated', site: site('a', 'terrain_20m') }, 'medium', deps()));
    expect(r).toMatchObject({ tier: 'terrain_20m', fallback: null });
  });

  it('curated terrain site whose file is missing: geometric with a visible reason', async () => {
    const r = check(await resolveHorizon({ kind: 'curated', site: site('a', 'terrain_20m') }, 'small',
      deps({ loadCurated: async () => { throw new Error('404'); } })));
    expect(r.tier).toBe('geometric');
    expect(r.fallback).toContain('small');
  });

  it('curated geometric site: geometric, nothing fell back', async () => {
    let called = false;
    const r = check(await resolveHorizon({ kind: 'curated', site: site('apollo', 'geometric', 0.67) }, 'medium',
      deps({ loadCurated: async () => { called = true; return terrain(20); } })));
    expect(r).toMatchObject({ tier: 'geometric', fallback: null });
    expect(called).toBe(false);
  });

  it('custom point north of 80 S: geometric without calling the backend', async () => {
    let called = false;
    const r = check(await resolveHorizon({ kind: 'custom', latDeg: -70, lonDegEast: 5 }, 'medium',
      deps({ fetchCustom: async () => { called = true; return { ok: true, profile: terrain(80) }; } })));
    expect(r.tier).toBe('geometric');
    expect(r.fallback).toContain('80');
    expect(called).toBe(false);
  });

  it('custom point inside the DEM with the backend up: terrain 80 m', async () => {
    const r = check(await resolveHorizon({ kind: 'custom', latDeg: -85.3, lonDegEast: 31.2 }, 'medium', deps()));
    expect(r).toMatchObject({ tier: 'terrain_80m', fallback: null, site: null });
  });

  it('custom point with the backend down, timing out, or throwing: geometric, labelled', async () => {
    for (const fetchCustom of [
      async () => ({ ok: false as const, reason: 'network' as const, detail: '' }),
      async () => ({ ok: false as const, reason: 'timeout' as const, detail: '' }),
      async (): Promise<BackendResult> => { throw new Error('boom'); },
    ]) {
      const r = check(await resolveHorizon({ kind: 'custom', latDeg: -85.3, lonDegEast: 31.2 }, 'medium', deps({ fetchCustom })));
      expect(r.tier).toBe('geometric');
      expect(r.fallback).toBeTruthy();
    }
  });

  it('a profile with an unknown resolution is not shown as terrain', async () => {
    const r = check(await resolveHorizon({ kind: 'custom', latDeg: -85, lonDegEast: 0 }, 'medium',
      deps({ fetchCustom: async () => ({ ok: true, profile: terrain(40) }) })));
    expect(r.tier).toBe('geometric');
    expect(r.fallback).toContain('40');
  });

  it('carries the pole warning near the pole', async () => {
    const r = await resolveHorizon({ kind: 'custom', latDeg: -89.97, lonDegEast: 45 }, 'medium', deps());
    expect(r.poleWarning).toContain('45° E');
  });
});
