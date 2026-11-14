import { describe, expect, it } from 'vitest';
import { decodePermalink, encodePermalink, parseCustomId } from './permalink';
import type { Scenario } from './types';

const DAY = 86_400_000;
const a: Scenario = { siteId: 'shackleton_rim', startMs: Date.UTC(2026, 10, 15, 6), durationMs: 29.5 * DAY, landerClass: 'medium' };

describe('permalinks (CONTRACTS section 9)', () => {
  it('round-trips both scenarios, the mode and the clock time', () => {
    const b = { ...a, siteId: 'custom:-85.3:31.2', startMs: a.startMs + 7 * DAY };
    const q = encodePermalink({ a, b, mode: 'game', tMs: a.startMs + 12345 });
    expect(decodePermalink(`?${q}`)).toEqual({ a, b, mode: 'game', tMs: a.startMs + 12345 });
  });
  it('uses the contract layout for a scenario', () => {
    expect(new URLSearchParams(encodePermalink({ a })).get('a')).toBe('shackleton_rim,2026-11-15T06:00:00Z,29.5,medium');
  });
  it('ignores unknown parameters and drops malformed ones', () => {
    expect(decodePermalink('?x=1&mode=zen&t=abc&a=site,not-a-date,7,medium')).toEqual({ a: undefined, b: undefined, mode: undefined, tMs: undefined });
    expect(decodePermalink('?a=s,2026-01-01T00:00:00Z,0,medium').a).toBeUndefined();
    expect(decodePermalink('?a=s,2026-01-01T00:00:00Z,7,huge').a).toBeUndefined();
    expect(decodePermalink('').a).toBeUndefined();
  });
  it('parses a custom point id and rejects out-of-range coordinates', () => {
    expect(parseCustomId('custom:-85.3:31.2')).toEqual({ latDeg: -85.3, lonDegEast: 31.2 });
    expect(parseCustomId('custom:-95:10')).toBeNull();
    expect(parseCustomId('shackleton_rim')).toBeNull();
  });
});
