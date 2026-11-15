import { describe, it, expect } from 'vitest';
import { createClock, MAX_FRAME_DT_MS, PANEL_INTERVAL_MS, SPEED_PRESETS, type ClockScheduler } from './clock';

/** Hand-driven scheduler: frames and timers run only when the test says so. */
function fakeScheduler() {
  let now = 0;
  let nextId = 1;
  const frames = new Map<number, (t: number) => void>();
  const timers = new Map<number, { at: number; cb: () => void }>();
  const sched: ClockScheduler = {
    now: () => now,
    requestFrame: (cb) => { const id = nextId++; frames.set(id, cb); return id; },
    cancelFrame: (id) => { frames.delete(id); },
    setTimer: (cb, ms) => { const id = nextId++; timers.set(id, { at: now + ms, cb }); return id; },
    clearTimer: (id) => { timers.delete(id); },
  };
  function runTimers() {
    for (const [id, t] of [...timers]) {
      if (t.at <= now) { timers.delete(id); t.cb(); }
    }
  }
  return {
    sched,
    pendingFrames: () => frames.size,
    /** Advance real time by dtMs and run one animation frame. */
    frame(dtMs: number) {
      now += dtMs;
      runTimers();
      const cbs = [...frames.values()];
      frames.clear();
      for (const cb of cbs) cb(now);
    },
    advance(dtMs: number) { now += dtMs; runTimers(); },
  };
}

const DAY = 86_400_000;
const START = Date.UTC(2026, 0, 1);

function setup(extra: Partial<Parameters<typeof createClock>[0]> = {}) {
  const f = fakeScheduler();
  const clock = createClock({ windowStartMs: START, windowEndMs: START + 7 * DAY, scheduler: f.sched, ...extra });
  return { f, clock };
}

describe('clock store (T2.5, CONTRACTS section 7)', () => {
  it('starts paused at the window start with the default speed', () => {
    const { clock } = setup();
    const s = clock.getState();
    expect(s.tMs).toBe(START);
    expect(s.playing).toBe(false);
    expect(SPEED_PRESETS).toContain(s.speedSimSecPerRealSec);
  });

  it('exposes exactly the Part07 speed presets', () => {
    expect([...SPEED_PRESETS]).toEqual([60, 600, 3600, 21600, 86400]);
  });

  it('getState returns the same object until something changes (no allocation per call)', () => {
    const { clock } = setup();
    expect(clock.getState()).toBe(clock.getState());
  });

  it('advances simulated time by real time x speed while playing', () => {
    const { f, clock } = setup({ speedSimSecPerRealSec: 3600 });
    clock.play();
    f.frame(16); // first frame only sets the reference time
    f.frame(100); // 0.1 s real at 3600x = 360 s simulated
    expect(clock.getTimeMs()).toBe(START + 360_000);
  });

  it('runs backwards with a negative speed and stops at the window start', () => {
    const { f, clock } = setup({ speedSimSecPerRealSec: -3600, tMs: START + 3600_000 });
    clock.play();
    f.frame(16);
    f.frame(100); // 0.1 s real at -3600x = -360 s
    expect(clock.getTimeMs()).toBe(START + 3600_000 - 360_000);
    for (let i = 0; i < 5; i++) f.frame(250); // 5 x -900 s passes the start
    expect(clock.getTimeMs()).toBe(START);
    expect(clock.getState().playing).toBe(false);
  });

  it('loops backwards from the start to the end of the window', () => {
    const { f, clock } = setup({ speedSimSecPerRealSec: -3600, tMs: START + 1000, loop: true });
    clock.play();
    f.frame(16);
    f.frame(250); // -900 s: crosses the start
    const t = clock.getTimeMs();
    expect(t).toBeGreaterThan(START);
    expect(t).toBeLessThanOrEqual(START + 7 * DAY);
    expect(t).toBe(START + 7 * DAY - (900_000 - 1000));
  });

  it('tells the panels at once when the loop wraps', () => {
    const { f, clock } = setup({ speedSimSecPerRealSec: 86400, tMs: START + 7 * DAY - 1000, loop: true });
    let calls = 0;
    clock.subscribe(() => calls++);
    clock.play();
    f.frame(16); // reference frame; publishes within the throttle window
    f.frame(30); // wraps well inside PANEL_INTERVAL_MS
    expect(clock.getState().tMs).toBe(clock.getTimeMs());
    expect(calls).toBeGreaterThan(0);
  });

  it('calls frame subscribers every frame with the live time', () => {
    const { f, clock } = setup({ speedSimSecPerRealSec: 60 });
    const seen: number[] = [];
    clock.subscribeFrame((t) => seen.push(t));
    clock.play();
    seen.length = 0;
    for (let i = 0; i < 60; i++) f.frame(1000 / 60);
    expect(seen.length).toBe(60);
    expect(seen[seen.length - 1]).toBe(clock.getTimeMs());
  });

  it('notifies panels at about 10 Hz or less during one second of 60 fps playback', () => {
    const { f, clock } = setup();
    clock.play();
    let panelCalls = 0;
    clock.subscribe(() => panelCalls++);
    for (let i = 0; i < 60; i++) f.frame(1000 / 60);
    expect(panelCalls).toBeGreaterThanOrEqual(8);
    expect(panelCalls).toBeLessThanOrEqual(11);
  });

  it('notifies panels at about 10 Hz or less while scrubbing at pointer rate, and delivers the last value', () => {
    const { f, clock } = setup();
    let panelCalls = 0;
    clock.subscribe(() => panelCalls++);
    for (let i = 1; i <= 120; i++) {
      f.advance(1000 / 120); // 120 pointer events per second
      clock.scrub(START + i * 60_000);
    }
    expect(panelCalls).toBeLessThanOrEqual(11);
    f.advance(PANEL_INTERVAL_MS); // trailing publish
    expect(clock.getState().tMs).toBe(START + 120 * 60_000);
  });

  it('play, pause and speed changes reach panels at once', () => {
    const { clock } = setup();
    let panelCalls = 0;
    clock.subscribe(() => panelCalls++);
    clock.play();
    expect(clock.getState().playing).toBe(true);
    clock.setSpeed(600);
    expect(clock.getState().speedSimSecPerRealSec).toBe(600);
    clock.pause();
    expect(clock.getState().playing).toBe(false);
    expect(panelCalls).toBe(3);
  });

  it('pause stops frames', () => {
    const { f, clock } = setup();
    clock.play();
    f.frame(16);
    clock.pause();
    expect(f.pendingFrames()).toBe(0);
    const t = clock.getTimeMs();
    f.frame(1000);
    expect(clock.getTimeMs()).toBe(t);
  });

  it('dragging the scrubber pauses playback (Part07)', () => {
    const { clock } = setup();
    clock.play();
    clock.scrub(START + DAY);
    expect(clock.getState().playing).toBe(false);
    expect(clock.getTimeMs()).toBe(START + DAY);
  });

  it('clamps setTime to the window', () => {
    const { clock } = setup();
    clock.setTime(START - DAY);
    expect(clock.getTimeMs()).toBe(START);
    clock.setTime(START + 100 * DAY);
    expect(clock.getTimeMs()).toBe(START + 7 * DAY);
  });

  it('stops at the window end when loop is off', () => {
    const { f, clock } = setup({ speedSimSecPerRealSec: 86400 });
    clock.play();
    f.frame(16);
    for (let i = 0; i < 40; i++) f.frame(200); // 8 s real = 8 days simulated
    expect(clock.getTimeMs()).toBe(START + 7 * DAY);
    expect(clock.getState().playing).toBe(false);
    expect(clock.getState().tMs).toBe(START + 7 * DAY);
  });

  it('wraps to the window start when loop is on', () => {
    const { f, clock } = setup({ speedSimSecPerRealSec: 86400, loop: true });
    clock.setTime(START + 7 * DAY - 0.5 * DAY);
    clock.play();
    f.frame(16);
    f.frame(200); // 0.2 days: still inside
    f.frame(200);
    f.frame(200); // now 0.1 days past the end -> wraps
    expect(clock.getState().playing).toBe(true);
    expect(clock.getTimeMs()).toBeCloseTo(START + 0.1 * DAY, -1);
  });

  it('pressing play at the window end starts again from the window start', () => {
    const { clock } = setup();
    clock.setTime(START + 7 * DAY);
    clock.play();
    expect(clock.getTimeMs()).toBe(START);
  });

  it('caps the step after a long gap between frames (hidden tab)', () => {
    const { f, clock } = setup({ speedSimSecPerRealSec: 60 });
    clock.play();
    f.frame(16);
    f.frame(60_000); // one minute with no frames
    expect(clock.getTimeMs()).toBe(START + MAX_FRAME_DT_MS * 60);
  });

  it('setWindow clamps the current time into the new window', () => {
    const { clock } = setup();
    clock.setTime(START + 5 * DAY);
    clock.setWindow(START, START + 2 * DAY);
    expect(clock.getTimeMs()).toBe(START + 2 * DAY);
    expect(clock.getState().windowEndMs).toBe(START + 2 * DAY);
  });

  it('rejects a bad window and a bad speed', () => {
    expect(() => setup({ windowEndMs: START })).toThrow(RangeError);
    const { clock } = setup();
    expect(() => clock.setSpeed(0)).toThrow(RangeError);
    expect(() => clock.setSpeed(-60)).not.toThrow();
    expect(() => clock.setSpeed(Number.NaN)).toThrow(RangeError);
  });

  describe('stepToNextEvent', () => {
    it('says unavailable when no event finder is connected', () => {
      const { clock } = setup();
      expect(clock.stepToNextEvent('sun', 'set')).toEqual({ status: 'unavailable' });
      expect(clock.getTimeMs()).toBe(START);
    });

    it('guards tMs >= windowEndMs without calling the finder', () => {
      const { clock } = setup();
      let called = false;
      clock.setEventFinder(() => { called = true; return { status: 'none', event: null }; });
      clock.setTime(START + 7 * DAY);
      expect(clock.stepToNextEvent('sun', 'rise')).toEqual({ status: 'none', event: null });
      expect(called).toBe(false);
    });

    it('jumps to set-earliest and rise-latest, pauses, and retains the EventRange', () => {
      const { clock } = setup();
      const limits: number[] = [];
      const riseEvent = { kind: 'rise' as const, earliestMs: START + DAY, latestMs: START + DAY + 60_000 };
      const setEvent = { kind: 'set' as const, earliestMs: START + 2 * DAY, latestMs: START + 2 * DAY + 60_000 };
      clock.setEventFinder((_body, kind, _from, limit) => {
        limits.push(limit);
        return { status: 'found', event: kind === 'rise' ? riseEvent : setEvent };
      });
      clock.play();
      expect(clock.stepToNextEvent('earth', 'rise')).toEqual({
        status: 'moved', tMs: riseEvent.latestMs, event: riseEvent,
      });
      expect(clock.getState().playing).toBe(false);
      expect(clock.getState().tMs).toBe(riseEvent.latestMs);
      expect(limits[0]).toBe(START + 7 * DAY);

      expect(clock.stepToNextEvent('sun', 'set')).toEqual({
        status: 'moved', tMs: setEvent.earliestMs, event: setEvent,
      });
      expect(clock.getTimeMs()).toBe(setEvent.earliestMs);
    });

    it('preserves none and incomplete results without moving', () => {
      const { clock } = setup();
      clock.setEventFinder(() => ({ status: 'none', event: null }));
      expect(clock.stepToNextEvent('sun', 'rise')).toEqual({ status: 'none', event: null });
      expect(clock.getTimeMs()).toBe(START);

      clock.setEventFinder(() => ({ status: 'incomplete', event: null, reason: 'data_gap' }));
      expect(clock.stepToNextEvent('sun', 'rise')).toEqual({ status: 'incomplete', event: null, reason: 'data_gap' });
      expect(clock.getTimeMs()).toBe(START);
    });

    it('rejects malformed finder results instead of treating them as no-event', () => {
      const { clock } = setup();
      for (const bad of [
        { kind: 'set' as const, earliestMs: START + DAY, latestMs: START + DAY }, // wrong kind for rise
        { kind: 'rise' as const, earliestMs: START, latestMs: START + DAY }, // not strictly after fromMs
        { kind: 'rise' as const, earliestMs: START + 7 * DAY, latestMs: START + 7 * DAY }, // not before exclusive end
        { kind: 'rise' as const, earliestMs: START + 2 * DAY, latestMs: START + DAY }, // inverted
        { kind: 'rise' as const, earliestMs: Number.NaN, latestMs: START + DAY }, // non-finite
      ]) {
        clock.setEventFinder(() => ({ status: 'found', event: bad }));
        expect(() => clock.stepToNextEvent('sun', 'rise')).toThrow(RangeError);
        expect(clock.getTimeMs()).toBe(START);
      }
    });
  });

  it('unsubscribe and dispose stop all callbacks', () => {
    const { f, clock } = setup();
    let panel = 0;
    let frame = 0;
    const un = clock.subscribe(() => panel++);
    clock.subscribeFrame(() => frame++);
    un();
    clock.play();
    expect(panel).toBe(0);
    clock.dispose();
    const before = frame;
    f.frame(16);
    f.frame(16);
    expect(frame).toBe(before);
    expect(f.pendingFrames()).toBe(0);
  });
});
