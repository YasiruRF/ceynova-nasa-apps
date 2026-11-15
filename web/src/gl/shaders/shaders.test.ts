import { describe, expect, it } from 'vitest';
import { CONTRACT_UNIFORMS, INTERNAL_UNIFORMS, declaredUniforms } from '../uniforms';
import {
  BLOOM_DOWN_FRAG,
  BLOOM_PREFILTER_FRAG,
  BLOOM_UP_FRAG,
  COMPOSITE_FRAG,
  FULLSCREEN_VERT,
} from '../post/shaders';
import { QUAD_VERT } from './chunks';
import { EARTH_FRAG } from './earth.frag';
import { MOON_FRAG } from './moon.frag';
import { SITE_FRAG } from './site.frag';
import { STARS_FRAG } from './stars.frag';
import { SUN_FRAG } from './sun.frag';

const SHADERS: Record<string, string> = {
  QUAD_VERT,
  MOON_FRAG,
  EARTH_FRAG,
  SUN_FRAG,
  STARS_FRAG,
  SITE_FRAG,
  FULLSCREEN_VERT,
  BLOOM_PREFILTER_FRAG,
  BLOOM_DOWN_FRAG,
  BLOOM_UP_FRAG,
  COMPOSITE_FRAG,
};

const names = (src: string): string[] => declaredUniforms(src).map((u) => u.name);

describe('shader sources follow docs/CONTRACTS.md section 8', () => {
  it.each(Object.entries(SHADERS))('%s is GLSL ES 3.00 with explicit precision', (_name, src) => {
    expect(src.startsWith('#version 300 es\n')).toBe(true);
    expect(src).toMatch(/precision highp float;/);
  });

  it.each(Object.entries(SHADERS))('%s declares only contract or listed internal uniforms', (_name, src) => {
    for (const u of declaredUniforms(src)) {
      const expected =
        (CONTRACT_UNIFORMS as Record<string, string>)[u.name] ?? (INTERNAL_UNIFORMS as Record<string, string>)[u.name];
      expect(expected, `uniform ${u.name} is not in the contract or the internal list`).toBeDefined();
      expect(u.type, `uniform ${u.name} has the wrong type`).toBe(expected);
    }
  });

  it('keeps the contract table verbatim', () => {
    expect(CONTRACT_UNIFORMS).toEqual({
      uSunDir: 'vec3',
      uEarthPosKm: 'vec3',
      uSunAngRad: 'float',
      uEarthAngRad: 'float',
      uSiteUp: 'vec3',
      uSiteEast: 'vec3',
      uSiteNorth: 'vec3',
      uMarginDeg: 'float',
      uExag: 'float',
      uResolution: 'vec2',
      uTimeS: 'float',
    });
  });

  it('no internal uniform reuses a contract name', () => {
    for (const name of Object.keys(INTERNAL_UNIFORMS)) expect(name in CONTRACT_UNIFORMS).toBe(false);
  });

  it('the Moon and Earth are lit by uSunDir, and the Moon also reads uEarthPosKm', () => {
    expect(names(MOON_FRAG)).toEqual(expect.arrayContaining(['uSunDir', 'uEarthPosKm', 'uResolution']));
    expect(names(EARTH_FRAG)).toEqual(expect.arrayContaining(['uSunDir', 'uResolution', 'uTimeS']));
    expect(names(SUN_FRAG)).toEqual(expect.arrayContaining(['uResolution', 'uTimeS']));
  });

  it('the final pass tone-maps with ACES and encodes sRGB', () => {
    expect(COMPOSITE_FRAG).toMatch(/toSrgb\(aces\(col\)\)/);
    expect(names(COMPOSITE_FRAG)).toEqual(expect.arrayContaining(['uGrain', 'uExposure', 'uBloomStrength']));
  });

  it('body shaders and the post chain both handle the RGBA8 fallback', () => {
    expect(MOON_FRAG).toMatch(/#ifdef LDR/);
    expect(BLOOM_PREFILTER_FRAG).toMatch(/#ifdef LDR/);
    expect(COMPOSITE_FRAG).toMatch(/#ifdef LDR/);
  });

  it('shaders never name a visibility state', () => {
    for (const src of Object.values(SHADERS)) expect(src).not.toMatch(/\b(clear|marginal|blocked)\b/i);
  });
});
