import { describe, expect, it } from 'vitest';
import { SPEED_PRESETS, createClock, type ClockScheduler } from '../../core/clock';
import { elapsedLabel, neighbourSpeed, scrubTo, speedLabel, stateLine, stepMessage, windowFraction } from './timeControlsLogic';

/** A scheduler that never fires on its own, so the test controls time. */
function manualScheduler(): ClockScheduler {
  let id = 0;
  return { now: () => 0, requestFrame: () => ++id, cancelFrame: () => undefined, setTimer: () => ++id, clearTimer: () => undefined };
}
const DAY = 86_400_000;
const makeClock = () => createClock({ windowStartMs: 0, windowEndMs: 10 * DAY, scheduler: manualScheduler() });

describe('time controls', () => {
  it('dragging the scrubber pauses playback and moves the clock', () => {
    const clock = makeClock();
    clock.play();
    expect(clock.getState().playing).toBe(true);
    scrubTo(clock, 0.25);
    expect(clock.getState().playing).toBe(false);
    expect(clock.getTimeMs()).toBe(2.5 * DAY);
  });

  it('keeps the scrubber inside the window', () => {
    const clock = makeClock();
    scrubTo(clock, 7);
    expect(clock.getTimeMs()).toBe(10 * DAY);
    scrubTo(clock, -1);
    expect(clock.getTimeMs()).toBe(0);
    expect(windowFraction(5 * DAY, 0, 10 * DAY)).toBe(0.5);
    expect(windowFraction(99 * DAY, 0, 10 * DAY)).toBe(1);
  });

  it('always shows the speed, playing or paused, for every preset', () => {
    expect(SPEED_PRESETS.map(speedLabel)).toEqual(['1 min', '10 min', '1 hour', '6 hours', '1 day']);
    for (const v of SPEED_PRESETS) {
      expect(stateLine(true, v)).toBe(`Playing · ${speedLabel(v)} per second`);
      expect(stateLine(false, v)).toBe(`Paused · ${speedLabel(v)} per second`);
    }
    expect(stateLine(true, 120)).toContain('120 s per second');
  });

  it('steps between presets and stops at the ends', () => {
    expect(neighbourSpeed(3600, 1)).toBe(21600);
    expect(neighbourSpeed(3600, -1)).toBe(600);
    expect(neighbourSpeed(86400, 1)).toBe(86400);
    expect(neighbourSpeed(60, -1)).toBe(60);
  });

  it('never claims an event that was not found', () => {
    expect(stepMessage({ status: 'moved', tMs: 1 }, 'sun', 'rise')).toBe('Moved to the next sunrise.');
    expect(stepMessage({ status: 'none' }, 'earth', 'set')).toBe('No Earthset before the end of the window.');
    expect(stepMessage({ status: 'unavailable' }, 'sun', 'set')).toMatch(/Select a site/);
  });

  it('reports unavailable when no event finder is connected', () => {
    expect(makeClock().stepToNextEvent('sun', 'rise')).toEqual({ status: 'unavailable' });
  });

  it('labels elapsed mission time', () => {
    expect(elapsedLabel(3 * DAY + 4 * 3_600_000 + 5, 0)).toBe('T+ 3 d 04 h');
    expect(elapsedLabel(-5, 0)).toBe('T+ 0 d 00 h');
  });
});
