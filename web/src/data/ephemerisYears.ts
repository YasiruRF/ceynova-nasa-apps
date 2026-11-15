/**
 * Lazy loading of yearly ephemeris files (docs/CONTRACTS.md section 2, Part05 "Delivery").
 *
 * A user downloads only the years they view. Each year is fetched once; concurrent requests for
 * the same year share one fetch. Parsed years go into the core/ephemeris.ts cache, so `sampleAt`
 * works for them afterwards. A failed fetch is not cached, so it can be retried.
 */

import { cachedEphemerisCoverage, hasEphemerisForYear, parseEphemeris, sampleAt, setEphemerisForYear } from '../core/ephemeris';
import { normalizeCoverage } from '../core/visibility';
import type { CoverageRange } from '../core/types';

/**
 * Time range with ephemeris coverage (Part05, verified in T1.1): 1969-07-01 UTC to 2150-01-21 UTC.
 * Only some of these years are generated so far (T5.7 adds the rest); a missing file is reported
 * as `missing`, never extrapolated.
 */
export const COVERAGE_START_MS = Date.UTC(1969, 6, 1);
export const COVERAGE_END_MS = Date.UTC(2150, 0, 21);

export type YearLoadErrorCode = 'out_of_range' | 'missing' | 'network' | 'bad_file';

export class YearLoadError extends Error {
  constructor(public readonly year: number, public readonly code: YearLoadErrorCode, message: string) {
    super(message);
    this.name = 'YearLoadError';
  }
}

/** Fetches the raw bytes of one year. Returns null when the file does not exist (HTTP 404). */
export type FetchYear = (year: number) => Promise<ArrayBuffer | null>;

export interface YearLoader {
  /** Resolves when the year is in the ephemeris cache. Rejects with YearLoadError. */
  ensureYear(year: number): Promise<void>;
  /** Loads every year that the window [startMs, endMs] touches. */
  ensureWindow(startMs: number, endMs: number): Promise<number[]>;
  /** Missing/out-of-range years become holes; network/corrupt files still reject. */
  availableWindow(startMs: number, endMs: number): Promise<CoverageRange[]>;
}

/** Calendar years (UTC) touched by [startMs, endMs]. Each yearly file covers its whole year (CONTRACTS section 2). */
export function yearsForWindow(startMs: number, endMs: number): number[] {
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs
    || !Number.isFinite(new Date(startMs).getTime()) || !Number.isFinite(new Date(endMs).getTime())) {
    throw new RangeError(`Bad window ${startMs} .. ${endMs}`);
  }
  const first = new Date(startMs).getUTCFullYear();
  const last = new Date(endMs).getUTCFullYear();
  const years: number[] = [];
  for (let y = first; y <= last; y++) years.push(y);
  return years;
}

function yearInCoverage(year: number): boolean {
  const yearStart = Date.UTC(year, 0, 1);
  const yearEnd = Date.UTC(year + 1, 0, 1);
  return Number.isInteger(year) && yearEnd > COVERAGE_START_MS && yearStart < COVERAGE_END_MS;
}

export function createYearLoader(fetchYear: FetchYear): YearLoader {
  const inFlight = new Map<number, Promise<void>>();

  async function fetchAndParse(year: number): Promise<void> {
    let buf: ArrayBuffer | null;
    try {
      buf = await fetchYear(year);
    } catch (err) {
      throw new YearLoadError(year, 'network', `Could not download ephemeris for ${year}: ${(err as Error).message}`);
    }
    if (buf === null) {
      throw new YearLoadError(year, 'missing', `Ephemeris for ${year} has not been generated yet.`);
    }
    try {
      const parsed = parseEphemeris(buf);
      if (parsed.header.year !== year) {
        throw new Error(`file for ${year} says year ${parsed.header.year}`);
      }
      if (parsed.header.format !== 1 || parsed.header.frame !== 'MOON_ME' || parsed.header.aberration !== 'LT+S'
        || !Number.isInteger(parsed.header.count) || parsed.header.count < 4
        || !Number.isFinite(parsed.stepMs) || parsed.stepMs <= 0
        || !Number.isFinite(parsed.maxSampleableMs)) throw new Error('invalid interpolation metadata');
      // Register only after validation; a bad file must not contaminate the shared sampler cache.
      setEphemerisForYear(year, parsed);
    } catch (err) {
      throw new YearLoadError(year, 'bad_file', `Ephemeris file for ${year} is not valid: ${(err as Error).message}`);
    }
  }

  function ensureYear(year: number): Promise<void> {
    if (!yearInCoverage(year)) {
      return Promise.reject(
        new YearLoadError(year, 'out_of_range', `${year} is outside the ephemeris range 1969-07-01 to 2150-01-21 UTC.`),
      );
    }
    if (hasEphemerisForYear(year)) return Promise.resolve();
    const existing = inFlight.get(year);
    if (existing) return existing;
    const p = fetchAndParse(year).finally(() => inFlight.delete(year));
    inFlight.set(year, p);
    return p;
  }

  return {
    ensureYear,
    async ensureWindow(startMs, endMs) {
      const years = yearsForWindow(startMs, endMs);
      await Promise.all(years.map(ensureYear));
      return years;
    },
    async availableWindow(startMs, endMs) {
      // Interval coverage is half-open, unlike the legacy loadYears request.
      yearsForWindow(startMs, endMs); // Validate before adjusting the exclusive endpoint.
      if (endMs === startMs) return [];
      const years = yearsForWindow(startMs, endMs - Math.min(1, (endMs - startMs) / 2));
      // Do not let a missing file discard successful siblings. Unexpected failures remain errors.
      await Promise.all(years.map(async (year) => {
        try { await ensureYear(year); }
        catch (err) {
          if (!(err instanceof YearLoadError) || (err.code !== 'missing' && err.code !== 'out_of_range')) throw err;
        }
      }));
      const start = Math.max(startMs, COVERAGE_START_MS), end = Math.min(endMs, COVERAGE_END_MS);
      if (end <= start) return [];
      return normalizeCoverage(cachedEphemerisCoverage(), start, end);
    },
  };
}

/** Browser fetch of `<base>ephemeris/<year>.bin`, the path in CONTRACTS section 2. */
export function httpFetchYear(baseUrl: string): FetchYear {
  return async (year) => {
    const res = await fetch(`${baseUrl}ephemeris/${year}.bin`);
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.arrayBuffer();
  };
}

/** No extrapolation; programming/parse errors are not disguised as missing coverage. */
export function availableSample(tMs: number) {
  if (tMs < COVERAGE_START_MS || tMs > COVERAGE_END_MS
      || !cachedEphemerisCoverage().some((r) => tMs >= r.startMs && tMs < r.endMs)) return null;
  return sampleAt(tMs);
}
