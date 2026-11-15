import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { SPEED_PRESETS, type ClockStore, type EventKind } from '../../core/clock';
import type { BodyName } from '../../core/types';
import { MockBadge, SourceTag } from '../components';
import { formatUtc } from '../MoonView/labels';
import { useClock, useClockFrame } from '../useClock';
import {
  EVENT_LABEL,
  elapsedLabel,
  fromUtcInput,
  isLive,
  neighbourSpeed,
  scrubTo,
  speedLabel,
  stateLine,
  stepMessage,
  timeRelation,
  toUtcInput,
  windowFraction,
} from './timeControlsLogic';
import './TimeControls.css';

const SCRUB_STEPS = 10_000;
const STEPS: Array<[BodyName, EventKind]> = [
  ['sun', 'rise'],
  ['sun', 'set'],
  ['earth', 'rise'],
  ['earth', 'set'],
];

export interface TimeControlsProps {
  clock: ClockStore;
  /** True while "step to next event" runs on the mock science layer. */
  eventsAreMock: boolean;
  /** A site is picked: the controls become one full-width bar along the bottom. */
  bar?: boolean;
  /** Drawn between the buttons and the scrubber (the timeline strips). */
  children?: ReactNode;
  /**
   * Moves the window so it holds `tMs` and puts the clock there; `live` also starts playing at 1 s per
   * second. Rejects with a readable message when that date has no ephemeris data.
   */
  onGoTo?: (tMs: number, live: boolean) => Promise<void>;
  /** The days the animation runs over; shown as From and To dates. */
  window?: PlayWindow;
}

/** Extra controls (path toggles, pins) that the Moon view puts into the play bar. */
export const PlayExtrasContext = createContext<ReactNode>(null);

const DAY = 86_400_000;
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export interface PlayWindow {
  startMs: number;
  durationMs: number;
  onWindow: (startMs: number, durationMs: number) => void;
  busy?: boolean;
  error?: string | null;
}

/** From and To dates for the animation, with a one-press "next 14 days". */
function WindowPicker({ w }: { w: PlayWindow }) {
  const endMs = w.startMs + w.durationMs;
  const parse = (v: string) => Date.parse(`${v}T00:00:00Z`);
  return (
    <div className="tc-window" role="group" aria-label="Animation window">
      <label className="tc-when__field">
        <span className="tc-when__label">From (UTC)</span>
        <input
          className="tc-when__input" type="date" min="1969-07-01" max="2040-11-30" value={isoDay(w.startMs)} disabled={w.busy}
          onChange={(e) => { const s = parse(e.target.value); if (Number.isFinite(s)) w.onWindow(s, w.durationMs); }}
        />
      </label>
      <label className="tc-when__field">
        <span className="tc-when__label">To (UTC)</span>
        <input
          className="tc-when__input" type="date" min="1969-07-01" max="2040-12-31" value={isoDay(endMs)} disabled={w.busy}
          onChange={(e) => { const t = parse(e.target.value); if (Number.isFinite(t) && t - w.startMs >= DAY) w.onWindow(w.startMs, t - w.startMs); }}
        />
      </label>
      <button type="button" className="tc-seg" disabled={w.busy} onClick={() => w.onWindow(Date.now(), 14 * DAY)}>Next 14 days</button>
      {w.error && <span className="tc-window__err" role="alert">{w.error}</span>}
    </div>
  );
}

const RELATION_LABEL = { past: 'Past', now: 'Now', future: 'Future' } as const;

/**
 * Time controls: play and pause, speed presets, loop, step to the next
 * event and a scrubber. Everything drives the one clock. The playing state and the
 * speed are always on screen. The scrubber thumb is moved every frame outside React.
 */
export function TimeControls({ clock, eventsAreMock, bar = false, children, onGoTo, window: playWindow }: TimeControlsProps) {
  const extras = useContext(PlayExtrasContext);
  const s = useClock(clock);
  const rangeEl = useRef<HTMLInputElement>(null);
  const fillEl = useRef<HTMLDivElement>(null);
  const [message, setMessage] = useState('');
  // Expanded by default: show play, state, scrubber, speed, loop, events and go-to date from the start.
  // On a phone the bar starts collapsed (play and scrubber only); the rest opens with the toggle.
  const [open, setOpen] = useState(() => !(typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 640px)').matches));
  const [draft, setDraft] = useState(() => toUtcInput(clock.getTimeMs()));
  const editing = useRef(false);
  // The real current time, re-read on every render (playback re-renders about 10 times a second).
  const realNow = Date.now();
  const live = isLive(s.playing, s.speedSimSecPerRealSec, s.tMs, realNow);
  const relation = timeRelation(s.tMs, realNow);

  useEffect(() => {
    if (!editing.current) setDraft(toUtcInput(s.tMs));
  }, [s.tMs]);

  // A hidden tab stops frames, so the clock falls behind real time. Coming back while following the
  // real clock, snap to it again.
  useEffect(() => {
    let wasLive = false;
    const onVis = () => {
      const st = clock.getState();
      if (document.hidden) wasLive = isLive(st.playing, st.speedSimSecPerRealSec, clock.getTimeMs(), Date.now());
      else if (wasLive && clock.getState().playing) clock.setTime(Date.now());
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [clock]);

  const goTo = (tMs: number, asLive: boolean) => {
    if (!onGoTo) return;
    setMessage('');
    onGoTo(tMs, asLive).catch((err: Error) => setMessage(err.message));
  };
  const goToDraft = () => {
    const ms = fromUtcInput(draft);
    if (ms === null) setMessage('Enter a date and time in UTC.');
    else goTo(ms, false);
  };

  const place = (tMs: number) => {
    const { windowStartMs, windowEndMs } = clock.getState();
    const f = windowFraction(tMs, windowStartMs, windowEndMs);
    if (rangeEl.current) rangeEl.current.value = String(Math.round(f * SCRUB_STEPS));
    if (fillEl.current) fillEl.current.style.transform = `scaleX(${f.toFixed(5)})`;
  };
  useClockFrame(clock, place);
  useEffect(() => place(clock.getTimeMs()));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'BUTTON' || t.tagName === 'TEXTAREA' || t.tagName === 'SUMMARY')) return;
      const st = clock.getState();
      if (e.key === ' ') {
        e.preventDefault();
        if (st.playing) clock.pause();
        else clock.play();
      } else if (e.key === ']') clock.setSpeed(neighbourSpeed(st.speedSimSecPerRealSec, 1));
      else if (e.key === '[') clock.setSpeed(neighbourSpeed(st.speedSimSecPerRealSec, -1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [clock]);

  const step = (body: BodyName, kind: EventKind) => {
    const text = stepMessage(clock.stepToNextEvent(body, kind), body, kind);
    // A mock event time will not agree with the real lighting on the Moon; say so every time.
    setMessage(eventsAreMock ? `${text} Mock data, not a real event time.` : text);
  };

  return (
    <section className="tc" data-bar={bar} data-open={open || message !== ''} aria-label="Time controls">
      <div className="tc-row">
        <button
          type="button"
          className="tc-play"
          aria-label={s.playing ? 'Pause' : 'Play'}
          onClick={() => (s.playing ? clock.pause() : clock.play())}
        >
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            {s.playing ? <path d="M3 2h4v12H3zM9 2h4v12H9z" /> : <path d="M4 2l10 6-10 6z" />}
          </svg>
        </button>

        <p className="tc-state" role="status" data-playing={s.playing}>
          <span className="tc-state__dot" aria-hidden="true" />
          {stateLine(s.playing, s.speedSimSecPerRealSec)}
        </p>

        <button type="button" className="tc-seg tc-more" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          {open ? 'Less' : 'Speed and date'}
        </button>

        <div className="tc-speeds" role="group" aria-label="Speed: simulated time per real second">
          {SPEED_PRESETS.map((v) => (
            <button
              key={v}
              type="button"
              className="tc-seg"
              aria-pressed={v === Math.abs(s.speedSimSecPerRealSec)}
              onClick={() => clock.setSpeed(s.speedSimSecPerRealSec < 0 ? -v : v)}
            >
              {speedLabel(v)}
            </button>
          ))}
        </div>

        <button
          type="button"
          className="tc-seg"
          aria-pressed={s.speedSimSecPerRealSec < 0}
          title="Run time backwards"
          onClick={() => clock.setSpeed(-s.speedSimSecPerRealSec)}
        >
          Reverse
        </button>

        <button type="button" className="tc-seg tc-loop" aria-pressed={s.loop} onClick={() => clock.setLoop(!s.loop)}>
          Loop
        </button>

        <details className="tc-step">
          <summary className="tc-seg">Next event</summary>
          <div className="tc-step__menu">
            {STEPS.map(([body, kind]) => (
              <button key={body + kind} type="button" className="tc-seg" onClick={() => step(body, kind)}>
                {EVENT_LABEL[body][kind]}
              </button>
            ))}
            {eventsAreMock && <MockBadge />}
          </div>
        </details>
      </div>

      {(playWindow || extras) && (
        <div className="tc-extras">
          {playWindow && <WindowPicker w={playWindow} />}
          {extras}
        </div>
      )}

      {onGoTo && (
        <div className="tc-when">
          <span className="tc-chip" data-relation={relation} data-live={live}>
            {live ? 'Live' : RELATION_LABEL[relation]}
          </span>
          <label className="tc-when__field">
            <span className="tc-when__label">Go to (UTC)</span>
            <input
              className="tc-when__input"
              type="datetime-local"
              min="1969-01-01T00:00"
              max="2040-12-01T00:00"
              value={draft}
              onFocus={() => (editing.current = true)}
              onBlur={() => (editing.current = false)}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && goToDraft()}
            />
          </label>
          <button type="button" className="tc-seg" onClick={goToDraft}>
            Go
          </button>
          <button type="button" className="tc-seg" aria-pressed={live} onClick={() => goTo(Date.now(), true)}>
            Live
          </button>
          <span className="tc-when__src">
            <SourceTag source="nasa" /> Sun, Earth, Moon from the NASA ephemeris
          </span>
        </div>
      )}

      {children}

      <div className="tc-scrub">
        <div className="tc-track" aria-hidden="true">
          <div className="tc-track__fill" ref={fillEl} />
        </div>
        <input
          ref={rangeEl}
          className="tc-range"
          type="range"
          min={0}
          max={SCRUB_STEPS}
          step={1}
          defaultValue={0}
          aria-label="Scrub through the mission window. Dragging pauses playback."
          aria-valuetext={`${formatUtc(s.tMs)}, ${elapsedLabel(s.tMs, s.windowStartMs)}`}
          onInput={(e) => scrubTo(clock, Number(e.currentTarget.value) / SCRUB_STEPS)}
        />
      </div>

      <div className="tc-foot">
        <span>{formatUtc(s.windowStartMs)}</span>
        <span className="tc-foot__now">{elapsedLabel(s.tMs, s.windowStartMs)}</span>
        <span>{formatUtc(s.windowEndMs)}</span>
      </div>

      <p className="tc-message" role="status">
        {message}
      </p>
    </section>
  );
}
