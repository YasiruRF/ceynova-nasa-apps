import { describe, expect, it } from 'vitest';
import type { Interval } from '../../core/types';
import { missionProgress, stateAt } from './missionProgress';

const D = 86_400_000;
const iv = (s: number, e: number, state: Interval['state']): Interval => ({
  startMs: s * D, endMs: e * D, state, startsBeforeWindow: false, endsAfterWindow: false,
});
const data = {
  startMs: 0,
  endMs: 10 * D,
  rows: { sun: [iv(0, 6, 'clear'), iv(6, 10, 'blocked')], earth: [iv(0, 10, 'marginal')], both: [iv(0, 4, 'clear'), iv(4, 10, 'blocked')] },
};

describe('missionProgress', () => {
  it('reports fraction, day and states mid-window', () => {
    const p = missionProgress(data, 5 * D);
    expect(p.fraction).toBeCloseTo(0.5);
    expect(p.day).toBe(6);
    expect(p.totalDays).toBe(10);
    expect(p.sun).toBe('clear');
    expect(p.earth).toBe('marginal');
    expect(p.both).toBe('blocked');
    expect(p.bothClearSoFarMs).toBe(4 * D);
  });

  it('clamps before and after the window', () => {
    expect(missionProgress(data, -5 * D).fraction).toBe(0);
    const end = missionProgress(data, 20 * D);
    expect(end.fraction).toBe(1);
    expect(end.day).toBe(10);
    expect(end.remainingMs).toBe(0);
    expect(end.sun).toBe('nodata');
  });

  it('counts a partly elapsed clear interval only up to now', () => {
    expect(missionProgress(data, 2 * D).bothClearSoFarMs).toBe(2 * D);
  });

  it('stateAt returns nodata outside every interval', () => {
    expect(stateAt([], 1)).toBe('nodata');
  });
});
