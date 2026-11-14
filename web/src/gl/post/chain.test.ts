import { describe, expect, it } from 'vitest';
import { bloomSizes, pickHdrFormat } from './chain';

describe('pickHdrFormat (CONTRACTS section 8, extension fallbacks)', () => {
  const none = { colorBufferFloat: false, colorBufferHalfFloat: false, textureFloatLinear: false };

  it('uses float buffers when the device can render to float or half float', () => {
    expect(pickHdrFormat({ ...none, colorBufferFloat: true })).toBe('rgba16f');
    expect(pickHdrFormat({ ...none, colorBufferHalfFloat: true })).toBe('rgba16f');
  });

  it('falls back to RGBA8 without render-to-float, or when forced', () => {
    expect(pickHdrFormat(none)).toBe('rgba8');
    expect(pickHdrFormat({ ...none, colorBufferFloat: true }, true)).toBe('rgba8');
  });
});

describe('bloomSizes', () => {
  it('starts at half resolution and halves each level', () => {
    expect(bloomSizes(1920, 1080)).toEqual([
      [960, 540],
      [480, 270],
      [240, 135],
      [120, 67],
      [60, 33],
      [30, 16],
    ]);
  });

  it('stops before a side drops below 8 pixels, but always has one level', () => {
    expect(bloomSizes(64, 64)).toEqual([
      [32, 32],
      [16, 16],
      [8, 8],
    ]);
    expect(bloomSizes(4, 4)).toEqual([[2, 2]]);
  });
});
