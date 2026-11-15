import { describe, expect, it } from 'vitest';
import { bestIndex, metricValue } from './PinCompare';

describe('PinCompare helpers', () => {
  it('picks the best index for pct (higher) and dur (lower)', () => {
    expect(bestIndex([0.5, 0.8, 0.6], 'pct')).toBe(1);
    expect(bestIndex([3600, 1200, 7200], 'dur')).toBe(1);
  });

  it('returns -1 on ties or fewer than two known values', () => {
    expect(bestIndex([0.7, 0.7], 'pct')).toBe(-1);
    expect(bestIndex([0.7, null], 'pct')).toBe(-1);
    expect(bestIndex([null, null], 'dur')).toBe(-1);
  });

  it('extracts cautious metric values or null when incomplete', () => {
    const complete = {
      metrics: {
        sun: { status: 'complete' as const, values: { visibleFraction: { cautious: 0.75, optimistic: 0.85 }, longestOutageMs: { cautious: 3600_000, optimistic: 1800_000 } } },
        earth: { status: 'complete' as const, values: { visibleFraction: { cautious: 0.9, optimistic: 0.95 }, longestOutageMs: { cautious: 600_000, optimistic: 0 } } },
        combined: { status: 'complete' as const, values: { bothVisibleFraction: { cautious: 0.65, optimistic: 0.8 } } },
      },
    } as Parameters<typeof metricValue>[0];

    expect(metricValue(complete, 'sun')).toBe(0.75);
    expect(metricValue(complete, 'dark')).toBe(3600_000);
    expect(metricValue(complete, 'earth')).toBe(0.9);
    expect(metricValue(complete, 'out')).toBe(600_000);
    expect(metricValue(complete, 'both')).toBe(0.65);
    expect(metricValue(null, 'sun')).toBeNull();
  });
});
