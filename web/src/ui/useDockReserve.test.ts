import { describe, expect, it } from 'vitest';
import { measureReserve } from './useDockReserve';

describe('measureReserve', () => {
  it('leaves room from the highest dock edge to the bottom of the viewport, plus a gap', () => {
    expect(measureReserve(740, [520])).toBe(228);
    expect(measureReserve(740, [520, 380])).toBe(368);
  });
  it('is zero with no dock and never negative', () => {
    expect(measureReserve(740, [])).toBe(0);
    expect(measureReserve(740, [900], 0)).toBe(0);
  });
  it('rounds a fractional edge up so the sheet never touches the dock', () => {
    expect(measureReserve(740, [520.4], 0)).toBe(220);
  });
});
