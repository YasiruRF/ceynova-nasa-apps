import { useEffect, useRef, useState, type ReactNode } from 'react';
import { SPEED_PRESETS, type ClockStore, type EventKind } from '../../core/clock';
import type { BodyName } from '../../core/types';
import { MockBadge } from '../components';
import { formatUtc } from '../MoonView/labels';
import { useClock, useClockFrame } from '../useClock';
import {
  EVENT_LABEL,
  elapsedLabel,
  neighbourSpeed,
  scrubTo,
  speedLabel,
  stateLine,
  stepMessage,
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
  /** True while "step to next event" runs on the mock science layer (T3.0). */
  eventsAreMock: boolean;
  /** A site is picked: the controls become one full-width bar along the bottom. */
  bar?: boolean;
  /** Drawn between the buttons and the scrubber (the timeline strips, T3.3). */
  children?: ReactNode;
}

/**
 * Time controls (T3.6, Part 7): play and pause, speed presets, loop, step to the next
 * event and a scrubber. Everything drives the one clock. The playing state and the
 * speed are always on screen. The scrubber thumb is moved every frame outside React.
 */
export function TimeControls({ clock, eventsAreMock, bar = false, children }: TimeControlsProps) {
  const s = useClock(clock);
  const rangeEl = useRef<HTMLInputElement>(null);
  const fillEl = useRef<HTMLDivElement>(null);
  const [message, setMessage] = useState('');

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
    <section className="tc" data-bar={bar} aria-label="Time controls">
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

        <div className="tc-speeds" role="group" aria-label="Speed: simulated time per real second">
          {SPEED_PRESETS.map((v) => (
            <button
              key={v}
              type="button"
              className="tc-seg"
              aria-pressed={v === s.speedSimSecPerRealSec}
              onClick={() => clock.setSpeed(v)}
            >
              {speedLabel(v)}
            </button>
          ))}
        </div>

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
