/**
 * The single simulated clock (docs/CONTRACTS.md section 7, Part01 rule 1, Part07 time controls).
 *
 * Two kinds of listener read it:
 * - React panels use `subscribe` + `getState` through `useSyncExternalStore`. They are told about
 *   time changes at most every PANEL_INTERVAL_MS (about 10 Hz), during playback and while scrubbing.
 *   Changes to playing, speed, loop or window reach them at once.
 * - The renderer uses `subscribeFrame` (every animation frame, synchronous) or `getTimeMs()`.
 *
 * Because panels are throttled, `getState().tMs` can lag the true time by up to PANEL_INTERVAL_MS
 * while playing. The renderer must read `getTimeMs()` or the frame callback's argument instead.
 *
 * Pure TypeScript: no DOM import. Frames and timers come from an injectable scheduler so tests
 * can drive the clock by hand.
 */

import type { BodyName, EventAvailability, EventRange, VisibilityEventKind } from './types';

export interface ClockState {
  tMs: number;
  playing: boolean;
  speedSimSecPerRealSec: number;
  windowStartMs: number;
  windowEndMs: number;
  loop: boolean;
}

export type EventKind = VisibilityEventKind;

/**
 * Finds the next event after `fromMs`, before exclusive `limitMs`, preserving none vs incomplete.
 * Supplied by core/events.ts (T2.4). The clock never invents an event.
 */
export type NextEventFinder = (body: BodyName, kind: EventKind, fromMs: number, limitMs: number) => EventAvailability;

export type StepResult =
  | { status: 'moved'; tMs: number; event: EventRange }
  | Extract<EventAvailability, { status: 'none' | 'incomplete' }>
  | { status: 'unavailable' }; // no event finder connected yet

export interface ClockScheduler {
  now: () => number;
  requestFrame: (cb: (nowMs: number) => void) => number;
  cancelFrame: (id: number) => void;
  setTimer: (cb: () => void, ms: number) => number;
  clearTimer: (id: number) => void;
}

export interface ClockOptions {
  windowStartMs: number;
  windowEndMs: number;
  tMs?: number;
  speedSimSecPerRealSec?: number;
  loop?: boolean;
  scheduler?: ClockScheduler;
}

export interface ClockStore {
  getState(): ClockState;
  getTimeMs(): number;
  subscribe(cb: () => void): () => void;
  subscribeFrame(cb: (tMs: number) => void): () => void;
  setTime(tMs: number): void;
  /** Scrubber drag: pauses playback, then sets the time (Part07). */
  scrub(tMs: number): void;
  play(): void;
  pause(): void;
  setSpeed(v: number): void;
  setLoop(loop: boolean): void;
  setWindow(startMs: number, endMs: number): void;
  setEventFinder(finder: NextEventFinder | null): void;
  stepToNextEvent(body: BodyName, kind: EventKind): StepResult;
  dispose(): void;
}

/** Simulated seconds per real second: 1 min, 10 min, 1 h, 6 h, 1 day (Part07, CONTRACTS section 7). */
export const SPEED_PRESETS = [60, 600, 3600, 21600, 86400] as const;

/** Panels are told about time changes no more often than this (about 10 Hz, Part01). */
export const PANEL_INTERVAL_MS = 100;

/**
 * Longest real time one frame may advance the clock. After the tab was hidden the browser stops
 * sending frames, and the first frame back would otherwise jump the clock forward by minutes.
 */
export const MAX_FRAME_DT_MS = 250;

const DEFAULT_SPEED = 3600;

function defaultScheduler(): ClockScheduler {
  const g = globalThis as typeof globalThis & {
    requestAnimationFrame?: (cb: (t: number) => void) => number;
    cancelAnimationFrame?: (id: number) => void;
  };
  const raf = g.requestAnimationFrame?.bind(g);
  const caf = g.cancelAnimationFrame?.bind(g);
  return {
    now: () => performance.now(),
    requestFrame: raf ?? ((cb) => setTimeout(() => cb(performance.now()), 16) as unknown as number),
    cancelFrame: caf ?? ((id) => clearTimeout(id)),
    setTimer: (cb, ms) => setTimeout(cb, ms) as unknown as number,
    clearTimer: (id) => clearTimeout(id),
  };
}

function checkWindow(startMs: number, endMs: number): void {
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    throw new RangeError(`Clock window must have finite start < end, got ${startMs} .. ${endMs}`);
  }
}

export function createClock(opts: ClockOptions): ClockStore {
  checkWindow(opts.windowStartMs, opts.windowEndMs);
  const sched = opts.scheduler ?? defaultScheduler();

  // Live values, changed every frame. Never handed to React directly.
  let tMs = opts.tMs ?? opts.windowStartMs;
  let playing = false;
  let speed = opts.speedSimSecPerRealSec ?? DEFAULT_SPEED;
  let windowStartMs = opts.windowStartMs;
  let windowEndMs = opts.windowEndMs;
  let loop = opts.loop ?? false;
  let finder: NextEventFinder | null = null;

  const clamp = (t: number) => Math.min(windowEndMs, Math.max(windowStartMs, t));
  tMs = clamp(tMs);
  if (speed === 0 || !Number.isFinite(speed)) throw new RangeError(`Clock speed must be non-zero and finite, got ${speed}`);

  // The snapshot React reads. Replaced only when panels are notified, so getState() never allocates.
  let snapshot: ClockState = makeSnapshot();
  const panelSubs = new Set<() => void>();
  const frameSubs = new Set<(t: number) => void>();
  let lastPanelPublishMs = -Infinity;
  let trailingTimer: number | null = null;
  let frameId: number | null = null;
  let lastFrameMs: number | null = null;
  let disposed = false;

  function makeSnapshot(): ClockState {
    return { tMs, playing, speedSimSecPerRealSec: speed, windowStartMs, windowEndMs, loop };
  }

  function publishNow(): void {
    if (trailingTimer !== null) {
      sched.clearTimer(trailingTimer);
      trailingTimer = null;
    }
    lastPanelPublishMs = sched.now();
    const s = snapshot;
    if (
      s.tMs === tMs && s.playing === playing && s.speedSimSecPerRealSec === speed &&
      s.windowStartMs === windowStartMs && s.windowEndMs === windowEndMs && s.loop === loop
    ) {
      return; // nothing changed since the last snapshot
    }
    snapshot = makeSnapshot();
    for (const cb of [...panelSubs]) cb();
  }

  /** Time-only change: publish at most every PANEL_INTERVAL_MS, with a trailing publish so the last value lands. */
  function publishThrottled(): void {
    const since = sched.now() - lastPanelPublishMs;
    if (since >= PANEL_INTERVAL_MS) {
      publishNow();
    } else if (trailingTimer === null) {
      trailingTimer = sched.setTimer(() => {
        trailingTimer = null;
        publishNow();
      }, PANEL_INTERVAL_MS - since);
    }
  }

  function emitFrame(): void {
    for (const cb of [...frameSubs]) cb(tMs);
  }

  function onFrame(nowMs: number): void {
    frameId = null;
    if (disposed || !playing) return;
    const dtMs = lastFrameMs === null ? 0 : Math.min(MAX_FRAME_DT_MS, Math.max(0, nowMs - lastFrameMs));
    lastFrameMs = nowMs;
    let next = tMs + dtMs * speed; // dt in real ms times sim s per real s = sim ms (negative speed runs backwards)
    let stopped = false;
    let wrapped = false;
    const span = windowEndMs - windowStartMs;
    if (next >= windowEndMs || next < windowStartMs) {
      if (loop) {
        next = windowStartMs + ((((next - windowStartMs) % span) + span) % span);
        wrapped = true;
      } else {
        next = speed > 0 ? windowEndMs : windowStartMs;
        playing = false;
        stopped = true;
      }
    }
    tMs = next;
    emitFrame();
    if (stopped) {
      lastFrameMs = null;
      publishNow();
    } else {
      // A wrap jumps the time across the whole window: tell the panels now, not up to 100 ms later,
      // so they never show end-of-window values next to a renderer already back at the start.
      if (wrapped) publishNow();
      publishThrottled();
      frameId = sched.requestFrame(onFrame);
    }
  }

  function stopFrames(): void {
    if (frameId !== null) sched.cancelFrame(frameId);
    frameId = null;
    lastFrameMs = null;
  }

  const store: ClockStore = {
    getState: () => snapshot,
    getTimeMs: () => tMs,

    subscribe(cb) {
      panelSubs.add(cb);
      return () => panelSubs.delete(cb);
    },

    subscribeFrame(cb) {
      frameSubs.add(cb);
      return () => frameSubs.delete(cb);
    },

    setTime(t) {
      if (!Number.isFinite(t)) throw new RangeError(`Clock time must be finite, got ${t}`);
      tMs = clamp(t);
      emitFrame();
      publishThrottled();
    },

    scrub(t) {
      if (playing) store.pause();
      store.setTime(t);
    },

    play() {
      if (disposed || playing) return;
      // Pressing play at the end of the window starts again (at the far end when running backwards).
      if (speed > 0 && tMs >= windowEndMs) tMs = windowStartMs;
      else if (speed < 0 && tMs <= windowStartMs) tMs = windowEndMs;
      playing = true;
      lastFrameMs = null;
      frameId = sched.requestFrame(onFrame);
      emitFrame();
      publishNow();
    },

    pause() {
      if (!playing) return;
      playing = false;
      stopFrames();
      publishNow();
    },

    setSpeed(v) {
      if (v === 0 || !Number.isFinite(v)) throw new RangeError(`Clock speed must be non-zero and finite, got ${v}`);
      speed = v;
      publishNow();
    },

    setLoop(v) {
      loop = v;
      publishNow();
    },

    setWindow(startMs, endMs) {
      checkWindow(startMs, endMs);
      windowStartMs = startMs;
      windowEndMs = endMs;
      tMs = clamp(tMs);
      emitFrame();
      publishNow();
    },

    setEventFinder(f) {
      finder = f;
    },

    stepToNextEvent(body, kind) {
      if (tMs >= windowEndMs) return { status: 'none', event: null };
      if (!finder) return { status: 'unavailable' };
      const res = finder(body, kind, tMs, windowEndMs);
      if (res.status !== 'found') return res;
      const ev = res.event;
      if (
        ev.kind !== kind ||
        !Number.isFinite(ev.earliestMs) ||
        !Number.isFinite(ev.latestMs) ||
        !(tMs < ev.earliestMs && ev.earliestMs <= ev.latestMs && ev.latestMs < windowEndMs)
      ) {
        throw new RangeError(`Malformed event range from finder: ${JSON.stringify(ev)}`);
      }
      const targetMs = kind === 'set' ? ev.earliestMs : ev.latestMs;
      if (playing) store.pause();
      tMs = targetMs;
      emitFrame();
      publishNow();
      return { status: 'moved', tMs: targetMs, event: ev };
    },

    dispose() {
      disposed = true;
      playing = false;
      stopFrames();
      if (trailingTimer !== null) sched.clearTimer(trailingTimer);
      trailingTimer = null;
      panelSubs.clear();
      frameSubs.clear();
    },
  };
  return store;
}
