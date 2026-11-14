import { describe, expect, it } from 'vitest';
import { MARGIN_DEG } from './config';

describe('MARGIN_DEG', () => {
  it('defines positive margins for all three fidelity tiers per CONTRACTS §1', () => {
    expect(MARGIN_DEG.terrain_20m).toBe(0.25);
    expect(MARGIN_DEG.terrain_80m).toBe(0.5);
    expect(MARGIN_DEG.geometric).toBe(0.05);
  });
});
