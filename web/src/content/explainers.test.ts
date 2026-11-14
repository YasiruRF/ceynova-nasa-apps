import { describe, expect, it } from 'vitest';
import { FORBIDDEN_WORDS } from '../ui/MethodPanel/methodContent';
import { EXPLAINERS, explainerById } from './explainers';

const words = (s: string) => s.trim().split(/\s+/).length;
const live = { sunElDeg: 0.8, earthElDeg: -2.04, marginDeg: 0.25, tierLabel: 'Terrain-aware · 20 m' };

describe('explainers (T5.2)', () => {
  it('has the six Part 7 explainers with unique ids', () => {
    expect(EXPLAINERS).toHaveLength(6);
    expect(new Set(EXPLAINERS.map((e) => e.id)).size).toBe(6);
  });
  it('keeps each one to about 60 words, with and without live state', () => {
    for (const e of EXPLAINERS) {
      expect(words(e.body()), e.id).toBeLessThanOrEqual(65);
      expect(words(e.body(live)), e.id).toBeLessThanOrEqual(75);
    }
  });
  it('never uses the forbidden wording', () => {
    for (const e of EXPLAINERS) {
      const text = `${e.title} ${e.body(live)}`.toLowerCase();
      for (const w of FORBIDDEN_WORDS) expect(text, e.id).not.toContain(w);
    }
  });
  it('fills in the current state when it is given', () => {
    expect(explainerById('low-sun').body(live)).toContain('0.8°');
    expect(explainerById('libration').body(live)).toContain('−2.0°');
    expect(explainerById('states').body(live)).toContain('0.25°');
    expect(explainerById('low-sun').body()).not.toContain('Right now');
  });
});
