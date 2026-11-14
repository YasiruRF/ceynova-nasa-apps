import rawCss from './components.css?raw';
import tokens from '../tokens.css?raw';
import { describe, expect, it } from 'vitest';

const css = rawCss.replace(/\/\*[\s\S]*?\*\//g, '');


/** Minimum white level (0..1) of each text token, read from tokens.css. */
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

/** Every `color:` declaration with its selector. */
function textColors(): { selector: string; value: string }[] {
  const out: { selector: string; value: string }[] = [];
  const rule = /([^{}]+)\{([^{}]*)\}/g;
  for (const m of css.matchAll(rule)) {
    const selector = m[1].trim();
    for (const d of m[2].matchAll(/(?:^|;|\s)color:\s*([^;]+);/g)) {
      out.push({ selector, value: d[1].trim() });
    }
  }
  return out;
}

describe('text colours (Design_Language section 2)', () => {
  const colors = textColors();

  it('finds text colours to check', () => {
    expect(colors.length).toBeGreaterThan(8);
  });

  it('every text colour is a --text-* token at or above 62% white', () => {
    for (const { selector, value } of colors) {
      const m = value.match(/^var\(--(text-[a-z]+)\)$/);
      expect(m, `${selector}: ${value}`).not.toBeNull();
      expect(m![1], selector).not.toBe('text-decorative');
      expect(whiteLevel(m![1]), `${selector}: ${value}`).toBeGreaterThanOrEqual(0.62);
    }
  });

  it('data labels and readouts are at or above 78% white', () => {
    const dataSelectors = ['.cn-tag', '.cn-chip', '.cn-metric__range', '.cn-metric__value'];
    for (const sel of dataSelectors) {
      const hit = colors.find((c) => c.selector === sel);
      expect(hit, sel).toBeDefined();
      const token = hit!.value.match(/var\(--(text-[a-z]+)\)/)![1];
      expect(whiteLevel(token), sel).toBeGreaterThanOrEqual(0.78);
    }
  });

  it('red is never a text colour', () => {
    expect(colors.some((c) => c.value.includes('accent-red'))).toBe(false);
  });

  it('red is only a background, and only on the alert and time chip', () => {
    const rule = /([^{}]+)\{([^{}]*)\}/g;
    for (const m of css.matchAll(rule)) {
      if (m[2].includes('accent-red')) {
        expect(m[1].replace(/\s+/g, ' ').trim()).toBe('.cn-alert, .cn-time-chip');
      }
    }
  });
});

describe('marginal is distinguishable without colour', () => {
  it('the hatch is a striped pattern, not a flat fill', () => {
    const m = css.match(/\.cn-hatch\s*\{([^}]*)\}/);
    expect(m).not.toBeNull();
    expect(m![1]).toContain('repeating-linear-gradient');
  });

  it('clear and blocked are flat fills, so they differ from the hatch', () => {
    for (const cls of ['.cn-swatch--clear', '.cn-swatch--blocked']) {
      const m = css.match(new RegExp(`${cls.replace('.', '\\.')}\\s*\\{([^}]*)\\}`));
      expect(m, cls).not.toBeNull();
      expect(m![1]).not.toContain('gradient');
    }
  });

  it('the three source tags differ by border style, not only colour', () => {
    const style = (k: string) =>
      css.match(new RegExp(`\\.cn-tag--${k}\\s*\\{([^}]*)\\}`))![1].match(/border-style:\s*(\w+)/)?.[1];
    expect(style('nasa')).toBe('solid');
    expect(style('derived')).toBe('dashed');
    expect(style('assumption')).toBe('dotted');
  });

  it('the mock badge has its own border style and a striped ground', () => {
    const m = css.match(/\.cn-tag--mock\s*\{([^}]*)\}/);
    expect(m).not.toBeNull();
    expect(m![1]).toMatch(/border-style:\s*double/);
    expect(m![1]).toContain('repeating-linear-gradient');
  });
});
