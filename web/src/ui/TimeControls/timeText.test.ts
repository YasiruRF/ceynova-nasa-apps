import { describe, it, expect } from 'vitest';
import { SPEED_PRESETS } from '../../core/clock';
import { eventName, formatUtc, SCRUB_STEPS, scrubToTime, speedLong, speedShort, stepMessage, timeToScrub } from './timeText';

describe('time controls wording (T3.6, Part07)', () => {
  it('names every Part07 speed preset in full and short form', () => {
    expect(SPEED_PRESETS.map(speedLong)).toEqual([
      '1 minute per second', '10 minutes per second', '1 hour per second', '6 hours per second', '1 day per second',
    ]);
    expect(SPEED_PRESETS.map(speedShort)).toEqual(['1 min/s', '10 min/s', '1 h/s', '6 h/s', '1 day/s']);
  });

  it('still shows a speed that is not a preset (the speed is always on screen)', () => {
    expect(speedLong(1234)).toBe('1234 simulated seconds per second');
    expect(speedShort(1234)).toBe('1234×');
  });

  it('labels times as UTC', () => {
    expect(formatUtc(Date.UTC(2026, 11, 28, 6, 30, 59))).toBe('2026-12-28 06:30 UTC');
  });

  it('uses the Part05 event names', () => {
    expect([eventName('sun', 'rise'), eventName('sun', 'set'), eventName('earth', 'rise'), eventName('earth', 'set')])
      .toEqual(['sunrise', 'sunset', 'Earthrise', 'Earthset']);
  });

  it('never claims an event that was not found', () => {
    expect(stepMessage({ status: 'moved', tMs: Date.UTC(2027, 0, 2, 3, 4) }, 'earth', 'set')).toBe('Moved to the next Earthset: 2027-01-02 03:04 UTC.');
    expect(stepMessage({ status: 'none' }, 'sun', 'rise')).toBe('No sunrise before the end of the mission window.');
    expect(stepMessage({ status: 'unavailable' }, 'sun', 'set')).toContain('not connected yet');
  });

  it('maps scrubber positions to window times and back, clamped to the window', () => {
    const a = Date.UTC(2026, 0, 1), b = a + 14 * 86_400_000;
    expect(timeToScrub(a, a, b)).toBe(0);
    expect(timeToScrub(b, a, b)).toBe(SCRUB_STEPS);
    expect(timeToScrub(a - 1e9, a, b)).toBe(0);
    expect(timeToScrub(b + 1e9, a, b)).toBe(SCRUB_STEPS);
    expect(scrubToTime(SCRUB_STEPS / 2, a, b)).toBe(a + 7 * 86_400_000);
    expect(scrubToTime(-5, a, b)).toBe(a);
    expect(Math.abs(scrubToTime(timeToScrub(a + 123_456_789, a, b), a, b) - (a + 123_456_789))).toBeLessThanOrEqual((b - a) / SCRUB_STEPS / 2);
  });
});
