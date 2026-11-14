/**
 * Time controls (T3.6; Part07 item 10 and "Time controls", CONTRACTS section 7).
 *
 * Play and pause, the five speed presets, step to the next event, loop, and a scrubber, all driving
 * the one clock store (T2.5). The playing state and the speed are always written on screen, so a
 * recording or screenshot is unambiguous (Part07). Dragging the scrubber pauses playback.
 *
 * The status line re-renders at about 10 Hz through useClock; the scrubber thumb follows every frame
 * through useClockFrame, so it never jumps back while dragging.
 */

import { useRef, useState, type ReactNode } from 'react';
import { SPEED_PRESETS, type ClockStore, type EventKind } from '../../core/clock';
import type { BodyName } from '../../core/types';
import { useClock, useClockFrame } from '../useClock';
import { eventName, formatUtc, SCRUB_STEPS, scrubToTime, speedLong, speedShort, stepMessage, timeToScrub } from './timeText';
import './TimeControls.css';

const EVENTS: [BodyName, EventKind][] = [
  ['sun', 'rise'],
  ['sun', 'set'],
  ['earth', 'rise'],
  ['earth', 'set'],
];

export interface TimeControlsProps {
  clock: ClockStore;
  /**
   * Shown next to the event buttons, for example the MockBadge while events come from the mock
   * layer (T3.0). Leave empty when the real core/events.ts is connected.
   */
  eventsBadge?: ReactNode;
  /** Hide the built-in scrubber when the timeline (T3.3) provides one. */
  showScrubber?: boolean;
}

export function TimeControls({ clock, eventsBadge, showScrubber = true }: TimeControlsProps) {
  const s = useClock(clock);
  const [stepNote, setStepNote] = useState('');
  const scrubRef = useRef<HTMLInputElement>(null);
  const dragging = useRef(false);

  useClockFrame(clock, (t) => {
    const el = scrubRef.current;
    if (el && !dragging.current) el.value = String(timeToScrub(t, clock.getState().windowStartMs, clock.getState().windowEndMs));
  });

  const step = (body: BodyName, kind: EventKind) => setStepNote(stepMessage(clock.stepToNextEvent(body, kind), body, kind));

  return (
    <div className="cn-time" role="group" aria-label="Time controls">
      <p className="cn-time__status" aria-live="polite">
        <span className="cn-time__state" data-playing={s.playing}>{s.playing ? '▶ Playing' : '❚❚ Paused'}</span>
        <span>· {speedLong(s.speedSimSecPerRealSec)}</span>
        {s.loop && <span>· Loop on</span>}
        <span className="cn-time__clock">{formatUtc(s.tMs)}</span>
      </p>

      {showScrubber && (
        <input
          ref={scrubRef}
          className="cn-time__scrub"
          type="range"
          min={0}
          max={SCRUB_STEPS}
          step={1}
          defaultValue={timeToScrub(s.tMs, s.windowStartMs, s.windowEndMs)}
          aria-label="Scrub through the mission window"
          aria-valuetext={formatUtc(s.tMs)}
          onPointerDown={() => {
            dragging.current = true;
            clock.pause(); // dragging the scrubber pauses playback (Part07)
          }}
          onPointerUp={() => (dragging.current = false)}
          onPointerCancel={() => (dragging.current = false)}
          onBlur={() => (dragging.current = false)}
          onChange={(e) => clock.scrub(scrubToTime(Number(e.target.value), s.windowStartMs, s.windowEndMs))}
        />
      )}

      <div className="cn-time__row">
        <button type="button" className="cn-time__play" aria-pressed={s.playing} onClick={() => (s.playing ? clock.pause() : clock.play())}>
          {s.playing ? 'Pause' : 'Play'}
        </button>
        <div className="cn-time__speeds" role="radiogroup" aria-label="Speed, simulated time per real second">
          {SPEED_PRESETS.map((v) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={v === s.speedSimSecPerRealSec}
              className="cn-time__speed"
              onClick={() => clock.setSpeed(v)}
            >
              {speedShort(v)}
            </button>
          ))}
        </div>
        <label className="cn-time__loop">
          <input type="checkbox" checked={s.loop} onChange={(e) => clock.setLoop(e.target.checked)} />
          Loop
        </label>
      </div>

      <div className="cn-time__row">
        <span className="cn-hud cn-time__label">Next</span>
        {EVENTS.map(([body, kind]) => (
          <button key={`${body}-${kind}`} type="button" className="cn-time__event" onClick={() => step(body, kind)}>
            {eventName(body, kind)}
          </button>
        ))}
        {eventsBadge}
      </div>
      {stepNote && <p className="cn-time__note" role="status">{stepNote}</p>}
    </div>
  );
}
