import { describe, expect, it } from 'vitest';
import type { Site } from '../../core/types';
import { limitsToConstraints, resolvePair } from './compareSites';

const site = (id: string) => ({ id, name: id, tier: 'geometric' }) as unknown as Site;
const sites = [site('a'), site('b'), site('c')];

describe('resolvePair', () => {
  it('uses the chosen A and B', () => {
    const { a, b } = resolvePair(sites, 'b', 'c', null);
    expect([a?.id, b?.id]).toEqual(['b', 'c']);
  });
  it('lets any two sites be compared regardless of the Moon selection', () => {
    const { a, b } = resolvePair(sites, 'c', 'a', sites[1]);
    expect([a?.id, b?.id]).toEqual(['c', 'a']);
  });
  it('never returns B equal to A', () => {
    const { a, b } = resolvePair(sites, 'b', 'b', null);
    expect(a?.id).toBe('b');
    expect(b?.id).not.toBe('b');
  });
  it('moves B off A when A is changed to the old B', () => {
    const { a, b } = resolvePair(sites, 'c', 'c', null);
    expect(a?.id).toBe('c');
    expect(b?.id).toBe('a');
  });
  it('follows the Moon selection until A is chosen', () => {
    expect(resolvePair(sites, null, null, sites[2]).a?.id).toBe('c');
  });
  it('handles a single site without a B', () => {
    const { a, b } = resolvePair([sites[0]], null, null, null);
    expect(a?.id).toBe('a');
    expect(b).toBeNull();
  });
});

describe('limitsToConstraints', () => {
  it('converts the user limits and returns null without them', () => {
    expect(limitsToConstraints({ minSunPct: 65, maxDarknessHrs: 48 })).toEqual({ minSunFraction: 0.65, maxDarknessMs: 172_800_000 });
    expect(limitsToConstraints(undefined)).toBeNull();
  });
});
