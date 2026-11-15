import { describe, expect, it } from 'vitest';
import { SPEED_PRESETS, createClock, type ClockScheduler } from '../../core/clock';
import { elapsedLabel, fromUtcInput, isLive, neighbourSpeed, timeRelation, toUtcInput, scrubTo, speedLabel, stateLine, stepMessage, windowFraction } from './timeControlsLogic';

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
    const ev = { kind: 'rise' as const, earliestMs: 1, latestMs: 2 };
    expect(stepMessage({ status: 'moved', tMs: 2, event: ev }, 'sun', 'rise')).toBe('Moved to the next sunrise.');
    expect(stepMessage({ status: 'none', event: null }, 'earth', 'set')).toBe('No Earthset before the end of the window.');
    expect(stepMessage({ status: 'incomplete', event: null, reason: 'data_gap' }, 'sun', 'rise')).toBe(
      'Next sunrise unavailable (data gap).',
    );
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

describe('go to a date and time, live, reverse', () => {
  it('reads and writes a UTC date-time with minute precision', () => {
    const t = Date.UTC(2026, 11, 14, 1, 27);
    expect(toUtcInput(t)).toBe('2026-12-14T01:27');
    expect(fromUtcInput('2026-12-14T01:27')).toBe(t);
    expect(fromUtcInput('')).toBeNull();
    expect(fromUtcInput('2026-13-40T99:99')).toBeNull();
  });

  it('says past, now or future against the real clock', () => {
    const now = Date.UTC(2026, 10, 15);
    expect(timeRelation(now - 3_600_000, now)).toBe('past');
    expect(timeRelation(now + 30_000, now)).toBe('now');
    expect(timeRelation(now + 3_600_000, now)).toBe('future');
  });

  it('is live only when playing forwards at 1 s per second near real time', () => {
    const now = 1_000_000;
    expect(isLive(true, 1, now + 1000, now)).toBe(true);
    expect(isLive(false, 1, now, now)).toBe(false);
    expect(isLive(true, 3600, now, now)).toBe(false);
    expect(isLive(true, -1, now, now)).toBe(false);
    expect(isLive(true, 1, now + 60_000, now)).toBe(false);
  });

  it('keeps the direction when stepping speed and labels backwards', () => {
    expect(neighbourSpeed(-3600, 1)).toBe(-21600);
    expect(speedLabel(-3600)).toBe('1 hour');
    expect(stateLine(true, -3600)).toBe('Playing backwards · 1 hour per second');
  });
});
