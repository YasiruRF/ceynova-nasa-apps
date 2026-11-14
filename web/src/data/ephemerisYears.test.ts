import { describe, it, expect, beforeEach } from 'vitest';
// @ts-ignore node types are not part of the web stack; Vitest runs in Node
import * as fs from 'node:fs';
// @ts-ignore
import * as path from 'node:path';
import { clearEphemerisCache, getEphemerisForYear, hasEphemerisForYear, sampleAt } from '../core/ephemeris';
import { createYearLoader, yearsForWindow, YearLoadError, type FetchYear } from './ephemerisYears';

declare const __dirname: string;

const dataDir = path.resolve(__dirname, '../../../data/ephemeris');

function realFile(year: number): ArrayBuffer | null {
  const p = path.join(dataDir, `${year}.bin`);
  if (!fs.existsSync(p)) return null;
  const b = fs.readFileSync(p);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
}

function countingFetch() {
  const calls: number[] = [];
  const fetchYear: FetchYear = async (year) => {
    calls.push(year);
    return realFile(year);
  };
  return { calls, fetchYear };
}

describe('ephemeris year loader (T2.5)', () => {
  beforeEach(() => clearEphemerisCache());

  it('lists the years a window touches', () => {
    expect(yearsForWindow(Date.UTC(2026, 5, 1), Date.UTC(2026, 5, 15))).toEqual([2026]);
    expect(yearsForWindow(Date.UTC(2026, 11, 20), Date.UTC(2027, 0, 10))).toEqual([2026, 2027]);
    expect(() => yearsForWindow(10, 5)).toThrow(RangeError);
  });

  it('loads a year once, even when asked several times at once', async () => {
    const { calls, fetchYear } = countingFetch();
    const loader = createYearLoader(fetchYear);
    await Promise.all([loader.ensureYear(2026), loader.ensureYear(2026), loader.ensureYear(2026)]);
    await loader.ensureYear(2026);
    expect(calls).toEqual([2026]);
    expect(hasEphemerisForYear(2026)).toBe(true);
  });

  it('loads both years for a window across New Year, and sampleAt then works there', async () => {
    const { calls, fetchYear } = countingFetch();
    const loader = createYearLoader(fetchYear);
    const years = await loader.ensureWindow(Date.UTC(2026, 11, 25), Date.UTC(2027, 0, 8));
    expect(years).toEqual([2026, 2027]);
    expect(calls.sort()).toEqual([2026, 2027]);
    const s = sampleAt(Date.UTC(2027, 0, 1, 0, 10));
    expect(Math.hypot(...s.sunUnit)).toBeCloseTo(1, 9);
  });

  it('reports a year that is not generated yet as missing, and does not cache the failure', async () => {
    let available = false;
    const loader = createYearLoader(async (y) => (available ? realFile(y) : null));
    await expect(loader.ensureYear(2026)).rejects.toMatchObject({ code: 'missing', year: 2026 });
    available = true;
    await expect(loader.ensureYear(2026)).resolves.toBeUndefined();
  });

  it('rejects years outside 1969-07-01 .. 2150-01-21 without fetching', async () => {
    const { calls, fetchYear } = countingFetch();
    const loader = createYearLoader(fetchYear);
    await expect(loader.ensureYear(1968)).rejects.toBeInstanceOf(YearLoadError);
    await expect(loader.ensureYear(2151)).rejects.toMatchObject({ code: 'out_of_range' });
    await expect(loader.ensureYear(1973)).rejects.toMatchObject({ code: 'missing' }); // in range, not generated
    expect(calls).toEqual([1973]);
  });

  it('reports network errors and corrupt files with their own codes', async () => {
    const net = createYearLoader(async () => { throw new Error('offline'); });
    await expect(net.ensureYear(2026)).rejects.toMatchObject({ code: 'network' });
    const bad = createYearLoader(async () => new ArrayBuffer(2));
    await expect(bad.ensureYear(2026)).rejects.toMatchObject({ code: 'bad_file' });
  });

  it('rejects a file whose header names a different year', async () => {
    const loader = createYearLoader(async () => realFile(2025));
    await expect(loader.ensureYear(2026)).rejects.toMatchObject({ code: 'bad_file' });
    expect(hasEphemerisForYear(2025)).toBe(false);
    expect(hasEphemerisForYear(2026)).toBe(false);
  });

  it('keeps available portions and padding when another touched year is absent', async () => {
    const loader = createYearLoader(async (y) => y === 2026 ? realFile(y) : null);
    const start = Date.UTC(2026, 11, 31), end = Date.UTC(2027, 0, 2);
    const ranges = await loader.availableWindow(start, end);
    const data = getEphemerisForYear(2026)!;
    expect(ranges).toEqual([{ startMs: start, endMs: data.maxSampleableMs }]);
    expect(() => sampleAt(data.maxSampleableMs - 1)).not.toThrow();
    expect(() => sampleAt(data.maxSampleableMs)).toThrow();
    await expect(loader.ensureWindow(start, end)).rejects.toMatchObject({ code: 'missing' });
  });

  it('clips available-window ranges to global coverage and propagates unexpected loading errors', async () => {
    const loader = createYearLoader(async () => null);
    expect(await loader.availableWindow(Date.UTC(1968, 0, 1), Date.UTC(1969, 0, 1))).toEqual([]);
    const corrupt = createYearLoader(async () => new ArrayBuffer(2));
    await expect(corrupt.availableWindow(Date.UTC(2026, 0, 1), Date.UTC(2026, 0, 2))).rejects.toMatchObject({ code: 'bad_file' });
  });

  it('does not fetch an unneeded next year at a half-open window end', async () => {
    const calls: number[] = [];
    const loader = createYearLoader(async (y) => {
      calls.push(y);
      if (y !== 2026) throw Error('next year is not needed');
      return realFile(y);
    });
    expect(await loader.availableWindow(Date.UTC(2026, 11, 31), Date.UTC(2027, 0, 1)))
      .toEqual([{ startMs: Date.UTC(2026, 11, 31), endMs: Date.UTC(2027, 0, 1) }]);
    expect(calls).toEqual([2026]);
  });
});
