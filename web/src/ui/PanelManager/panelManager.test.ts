import { describe, expect, it } from 'vitest';
import rawCss from './PanelManager.css?raw';
import tokens from '../tokens.css?raw';
import {
  bringToFront,
  clampPanelPosition,
  createInitialPanelState,
  panelReducer,
  type PanelConfig,
} from './panelState';

const SAMPLE_PANELS: PanelConfig[] = [
  { id: 'site', title: 'Site', defaultPosition: { x: 24, y: 24 } },
  { id: 'metrics', title: 'Metrics', defaultPosition: { x: 360, y: 24 } },
  { id: 'method', title: 'Method', defaultPosition: { x: 24, y: 260 }, defaultCollapsed: true },
];

function whiteLevel(token: string): number {
  const m = tokens.match(new RegExp(`--${token}:\\s*([^;]+);`));
  if (!m) throw new Error(`token --${token} not found`);
  const v = m[1].trim().toLowerCase();
  const rgba = v.match(/^rgba\(\s*255,\s*255,\s*255,\s*([\d.]+)\s*\)$/);
  if (rgba) return Number(rgba[1]);
  const hex = v.match(/^#([0-9a-f]{6})$/);
  if (hex) {
    const n = parseInt(hex[1], 16);
    return Math.min(n >> 16, (n >> 8) & 255, n & 255) / 255;
  }
  throw new Error(`cannot read --${token}: ${v}`);
}

describe('panelState z-ordering and collapse', () => {
  it('moves focused panel to top of zOrder without duplicates', () => {
    expect(bringToFront(['site', 'metrics', 'method'], 'site')).toEqual([
      'metrics',
      'method',
      'site',
    ]);
  });

  it('focuses on dispatch and ignores unknown ids', () => {
    const init = createInitialPanelState(SAMPLE_PANELS);
    const focused = panelReducer(init, { type: 'focus', id: 'site' });
    expect(focused.zOrder).toEqual(['metrics', 'method', 'site']);
    expect(panelReducer(focused, { type: 'focus', id: 'missing' })).toBe(focused);
  });

  it('toggles collapse and brings expanded panel to front', () => {
    const init = createInitialPanelState(SAMPLE_PANELS);
    expect(init.panels.method.collapsed).toBe(true);
    const expanded = panelReducer(init, { type: 'toggle', id: 'method' });
    expect(expanded.panels.method.collapsed).toBe(false);
    expect(expanded.zOrder[expanded.zOrder.length - 1]).toBe('method');
  });
});

describe('clampPanelPosition (scrubber and viewport safety)', () => {
  const viewport = { width: 1280, height: 720 };
  const panelSize = { width: 320, height: 220 };
  const reservedBottom = 96;

  it('clamps negative coordinates to the edge margin', () => {
    expect(clampPanelPosition({ x: -50, y: -20 }, panelSize, viewport, reservedBottom)).toEqual({
      x: 8,
      y: 8,
    });
  });

  it('prevents panels from overlapping the reserved bottom scrubber zone', () => {
    const clamped = clampPanelPosition({ x: 400, y: 650 }, panelSize, viewport, reservedBottom);
    expect(clamped.y + panelSize.height).toBeLessThanOrEqual(viewport.height - reservedBottom - 8);
  });

  it('clamps right edge inside viewport', () => {
    const clamped = clampPanelPosition({ x: 1200, y: 100 }, panelSize, viewport, reservedBottom);
    expect(clamped.x + panelSize.width).toBeLessThanOrEqual(viewport.width - 8);
  });

  it('clamps all panels on viewport resize', () => {
    const init = createInitialPanelState(SAMPLE_PANELS, { width: 1280, height: 800 }, 96);
    const resized = panelReducer(init, {
      type: 'clampAll',
      viewport: { width: 800, height: 500 },
      reservedBottom: 96,
    });
    expect(resized.panels.method.y + 200).toBeLessThanOrEqual(500 - 96 - 8);
  });
});

describe('mobile bottom sheet and tabs', () => {
  it('opens sheet when selecting a new tab and toggles when tapping active tab', () => {
    const init = createInitialPanelState(SAMPLE_PANELS);
    expect(init.sheetOpen).toBe(false);

    const opened = panelReducer(init, { type: 'selectTab', id: 'metrics' });
    expect(opened.activeTab).toBe('metrics');
    expect(opened.sheetOpen).toBe(true);

    const closed = panelReducer(opened, { type: 'selectTab', id: 'metrics' });
    expect(closed.sheetOpen).toBe(false);
  });
});

describe('PanelManager.css contrast and pointer-events', () => {
  const css = rawCss.replace(/\/\*[\s\S]*?\*\//g, '');

  it('keeps overlay layer pointer-events: none so it never traps the scrubber', () => {
    expect(css).toMatch(/\.cn-panel-layer\s*\{[^}]*pointer-events:\s*none;/);
  });

  it('uses --text-* tokens at or above 62% white for all text', () => {
    const rule = /([^{}]+)\{([^{}]*)\}/g;
    for (const m of css.matchAll(rule)) {
      const selector = m[1].trim();
      for (const d of m[2].matchAll(/(?:^|;|\s)color:\s*([^;]+);/g)) {
        const value = d[1].trim();
        const token = value.match(/^var\(--(text-[a-z]+)\)$/);
        expect(token, `${selector}: ${value}`).not.toBeNull();
        expect(whiteLevel(token![1]), `${selector}: ${value}`).toBeGreaterThanOrEqual(0.62);
      }
    }
  });
});
