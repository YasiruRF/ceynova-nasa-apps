import { describe, expect, it } from 'vitest';
import { MARGIN_DEG } from '../../core/config';
import {
  ASSUMPTIONS, DEMS, FORBIDDEN_WORDS, KERNELS, LIMITS, TIER_MEANING, VALIDATION_ROWS, marginRows,
} from './methodContent';

const asText = JSON.stringify([ASSUMPTIONS, LIMITS, KERNELS, DEMS, TIER_MEANING, VALIDATION_ROWS]).toLowerCase();

describe('method content', () => {
  it('tags every assumption as an assumption and names where it came from', () => {
    expect(ASSUMPTIONS.length).toBeGreaterThan(0);
    for (const a of ASSUMPTIONS) {
      expect(a.source).toBe('assumption');
      expect(a.from).toMatch(/docs\//);
    }
  });
  it('never tags a limit as NASA data or as an assumption', () => {
    for (const l of LIMITS) expect(l.source).toBe('derived');
  });
  it('reads margins from core/config, not from a copy', () => {
    for (const r of marginRows()) expect(r.marginDeg).toBe(MARGIN_DEG[r.tier]);
  });
  it('keeps the validation table consistent with its own differences', () => {
    for (const r of VALIDATION_ROWS) expect(Math.abs(r.spice - r.horizons - r.diff)).toBeLessThan(2e-6);
    expect(Math.max(...VALIDATION_ROWS.map((r) => Math.abs(r.diff)))).toBeCloseTo(0.000021, 6);
  });
  it('lists the six kernels of the kernel set', () => {
    expect(KERNELS.map((k) => k.file)).toContain('de440s.bsp');
    expect(KERNELS).toHaveLength(6);
  });
  it('uses only the fixed vocabulary', () => {
    for (const w of FORBIDDEN_WORDS) expect(asText).not.toContain(w);
  });
});
