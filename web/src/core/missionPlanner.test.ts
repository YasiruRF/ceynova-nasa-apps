import { describe, expect, it } from 'vitest';
import { DEFAULT_REQUIREMENTS, hasRequirements, plannerSummary, toConstraints } from './missionPlanner';

describe('missionPlanner', () => {
  it('has no constraints by default, so nothing is scored', () => {
    expect(hasRequirements(DEFAULT_REQUIREMENTS)).toBe(false);
  });
  it('converts form units to constraint units and ignores invalid input', () => {
    const c = toConstraints({ ...DEFAULT_REQUIREMENTS, minSunPct: 40, maxDarknessHours: 48, minBothPct: 150, maxEarthBlackoutHours: -1 });
    expect(c).toEqual({ minSunFraction: 0.4, maxDarknessMs: 48 * 3_600_000 });
  });
  it('summarises only from computed values', () => {
    const rows = [
      { name: 'A', outcome: 'Confirmed' as const, sunFraction: 0.5 },
      { name: 'B', outcome: 'Possible' as const, sunFraction: 0.7 },
      { name: 'C', outcome: 'Fail' as const, sunFraction: null },
    ];
    const s = plannerSummary(rows, true);
    expect(s[0]).toBe('1 of 3 scenarios meet your requirements on the cautious reading, and 1 more only on the optimistic reading.');
    expect(s[1]).toContain('B has the largest share');
    expect(plannerSummary(rows, false)).toHaveLength(1);
    expect(plannerSummary([], true)).toEqual([]);
  });
});
