import { describe, expect, it } from 'vitest';
import type { Scenario } from '../../core/types';
import { EXAMPLE_PROFILES } from '../../test/synthetic';
import { FORBIDDEN_WORDS } from '../MethodPanel/methodContent';
import { constraintRows, marginText } from './constraintRows';
import { mockScenarioResult } from '../../test/synthetic';

const DAY = 86_400_000;
const A: Scenario = { siteId: 'shackleton_rim', landerClass: 'medium', startMs: Date.UTC(2026, 10, 14), durationMs: 14 * DAY };
const B: Scenario = { ...A, startMs: A.startMs + 7 * DAY };
const ra = mockScenarioResult(A, 'terrain_20m');
const rb = mockScenarioResult(B, 'terrain_20m');

describe('mock scenario result', () => {
  it('covers its own window with the three rows', () => {
    for (const r of [ra, rb]) {
      expect(r.sun[0].startMs).toBe(r.scenario.startMs);
      expect(r.sun[r.sun.length - 1].endMs).toBe(r.scenario.startMs + r.scenario.durationMs);
      expect(r.metrics.windowMs).toBe(14 * DAY);
    }
  });
});

describe('constraint rows', () => {
  const profile = EXAMPLE_PROFILES.find((p) => p.id === 'comms-critical')!;
  const rows = constraintRows(profile, ra, rb);
  it('has one row per constraint the profile sets', () => {
    expect(rows.map((r) => r.key).sort()).toEqual(Object.keys(profile.constraints).sort());
  });
  it('judges pass or fail at the cautious end for both scenarios', () => {
    const r = rows.find((x) => x.key === 'minBothFraction')!;
    const aBoth = ra.metrics.combined.status === 'complete' ? ra.metrics.combined.values.bothVisibleFraction.cautious : 0;
    const bBoth = rb.metrics.combined.status === 'complete' ? rb.metrics.combined.values.bothVisibleFraction.cautious : 0;
    expect(r.a.pass).toBe(aBoth >= (profile.constraints.minBothFraction ?? 0));
    expect(r.b.pass).toBe(bBoth >= (profile.constraints.minBothFraction ?? 0));
  });
  it('words the margin from the limit', () => {
    const check = (key: 'minSunFraction' | 'maxDarknessMs', limit: number, cautious: number) =>
      marginText({
        key, limit, comparison: key === 'minSunFraction' ? 'minimum' : 'maximum',
        unit: key === 'minSunFraction' ? 'fraction' : 'ms', section: 'sun',
        coverage: { ranges: [], knownMs: 1, missingMs: 0, fraction: 1 },
        status: 'complete',
        value: { cautious, optimistic: cautious },
        pass: { cautious: true, optimistic: true },
        headroom: { cautious: key === 'minSunFraction' ? cautious - limit : limit - cautious, optimistic: 0 },
      });
    expect(check('minSunFraction', 0.5, 0.62)).toBe('12 points inside the limit');
    expect(check('minSunFraction', 0.5, 0.4)).toBe('10 points outside the limit');
    expect(check('maxDarknessMs', 3_600_000 * 10, 3_600_000 * 4)).toBe('6 h inside the limit');
    expect(check('maxDarknessMs', 3_600_000, 3_600_000)).toBe('exactly at the limit');
  });
  it('uses only the fixed vocabulary and no overall score', () => {
    const text = JSON.stringify(rows).toLowerCase();
    for (const w of [...FORBIDDEN_WORDS, 'better', 'worse', 'score']) expect(text).not.toContain(w);
  });
});
