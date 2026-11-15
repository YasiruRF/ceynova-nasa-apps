import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LANDER_PANEL_AREA_M2, MARGIN_DEG, OBSERVER_HEIGHT_M } from './config';

describe('MARGIN_DEG', () => {
  it('defines positive margins for all three fidelity tiers per CONTRACTS §1', () => {
    expect(MARGIN_DEG.terrain_20m).toBe(0.25);
    expect(MARGIN_DEG.terrain_80m).toBe(0.5);
    expect(MARGIN_DEG.geometric).toBe(0.05);
  });
});

describe('lander_classes.json (T1.8)', () => {
  it('matches OBSERVER_HEIGHT_M and LANDER_PANEL_AREA_M2 and labels every example value', () => {
    const raw = readFileSync(resolve(__dirname, '../../../data/lander_classes.json'), 'utf8');
    const doc = JSON.parse(raw) as {
      classes: Record<string, { id: string; height_m: number; panel_area_m2: number; example?: boolean; source?: string | null }>;
    };
    for (const cls of ['small', 'medium', 'large'] as const) {
      const entry = doc.classes[cls];
      expect(entry).toBeDefined();
      expect(entry.id).toBe(cls);
      expect(entry.height_m).toBe(OBSERVER_HEIGHT_M[cls]);
      expect(entry.panel_area_m2).toBe(LANDER_PANEL_AREA_M2[cls]);
      const hasSource = typeof entry.source === 'string' && entry.source.trim().length > 0;
      expect(hasSource || entry.example === true).toBe(true);
    }
  });
});
