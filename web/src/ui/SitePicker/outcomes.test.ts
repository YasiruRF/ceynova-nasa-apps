import { describe, expect, it } from 'vitest';
import type { Site } from '../../core/types';
import { EXAMPLE_PROFILES, mockEvaluate, mockScenarioResult, mockScience } from '../../test/synthetic';
import { outcomeSummary, profileOutcomes } from './outcomes';

const site = (id: string, tier: Site['tier'] = 'terrain_20m'): Site => ({
  id, name: id, latDeg: -85, lonDegEast: 0, tier, category: 'c', coordKind: 'k', coordSource: 's', coordNote: '', verified: true,
});
const START = Date.UTC(2026, 10, 14);
const sites = ['a', 'b', 'c', 'd', 'e'].map((id) => site(id));

describe('profileOutcomes', () => {
  const profile = EXAMPLE_PROFILES[0];
  const out = profileOutcomes(sites, profile, START, mockScience);
  it('gives every site one of the three outcomes', () => {
    expect(Object.keys(out).sort()).toEqual(['a', 'b', 'c', 'd', 'e']);
    for (const v of Object.values(out)) expect(['Confirmed', 'Possible', 'Fail']).toContain(v);
  });
  it('uses the same rule as scoring on the same metrics', () => {
    const r = mockScenarioResult({ siteId: 'a', landerClass: 'medium', startMs: START, durationMs: profile.durationMs }, 'terrain_20m');
    const ev = mockEvaluate(profile, r.metrics);
    expect(ev.status).toBe('complete');
    expect(out.a).toBe(ev.outcome);
  });
  it('summarises the counts in words', () => {
    expect(outcomeSummary({ a: 'Confirmed', b: 'Fail', c: 'Fail' })).toBe('1 Confirmed, 0 Possible, 2 Fail');
  });
});
