/**
 * Clock lab (T2.5): a dev-only test page for the clock store, the panel hook and the worker.
 * Open http://localhost:5173/clock-lab.html with `npm run dev`. It shows no science values.
 *
 * It measures the two T2.5 "Done when" numbers live: frames per second seen by a frame subscriber,
 * and React commits per second of a panel that reads the clock with useClock. Both are also put
 * on window.__clockLab so they can be read from the browser console.
 */

import { Profiler, StrictMode, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../tokens.css';
import { createClock, SPEED_PRESETS, type ClockStore } from '../../core/clock';
import { startIntervalsWorker } from '../../worker/client';
import { useClock, useClockFrame } from '../useClock';

const START = Date.UTC(2026, 11, 28); // window crosses New Year on purpose (two ephemeris years)
const DURATION = 14 * 86_400_000;

// One clock for the page, created outside React so StrictMode's double effects cannot dispose it.
const clock = createClock({ windowStartMs: START, windowEndMs: START + DURATION, speedSimSecPerRealSec: 3600 });

const stats = { fps: 0, panelCommitsPerSec: 0, clockFramesPerSec: 0, frames: 0, panelCommits: 0, clockFrames: 0 };
(window as unknown as { __clockLab: typeof stats }).__clockLab = stats;

const fmt = (t: number) => new Date(t).toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
const speedLabel: Record<number, string> = { 60: '1 min/s', 600: '10 min/s', 3600: '1 h/s', 21600: '6 h/s', 86400: '1 day/s' };

const box: React.CSSProperties = {
  border: '1px solid var(--border)', background: 'var(--surface)', padding: 16, borderRadius: 4, margin: '0 0 16px',
};
const btn: React.CSSProperties = {
  minHeight: 44, minWidth: 44, padding: '0 14px', background: 'var(--surface-elevated)', color: 'var(--text-primary)',
  border: '1px solid var(--border)', borderRadius: 4, font: 'inherit', cursor: 'pointer',
};

/** A panel: re-renders only when the clock tells panels (about 10 Hz). */
function StatePanel({ clock }: { clock: ClockStore }) {
  const s = useClock(clock);
  return (
    <div style={box}>
      <p className="cn-hud" style={{ margin: '0 0 8px' }}>Panel (useClock)</p>
      <div style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-data)' }}>
        <div>{fmt(s.tMs)}</div>
        <div>{s.playing ? 'PLAYING' : 'PAUSED'} · {speedLabel[s.speedSimSecPerRealSec] ?? `${s.speedSimSecPerRealSec}x`} · loop {s.loop ? 'on' : 'off'}</div>
      </div>
    </div>
  );
}

/** Frame-rate readout written straight to the DOM from the frame subscriber; never re-renders. */
function FrameReadout({ clock }: { clock: ClockStore }) {
  const timeRef = useRef<HTMLSpanElement>(null);
  useClockFrame(clock, (t) => {
    stats.clockFrames++;
    if (timeRef.current) timeRef.current.textContent = fmt(t);
  });
  return (
    <div style={box}>
      <p className="cn-hud" style={{ margin: '0 0 8px' }}>Renderer stand-in (subscribeFrame, no React)</p>
      <div style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-data)' }}>
        <span ref={timeRef}>{fmt(clock.getTimeMs())}</span>
      </div>
    </div>
  );
}

function Lab() {
  const s = useClock(clock);
  const [rates, setRates] = useState({ fps: 0, commits: 0, clockFrames: 0 });
  const [workerMsg, setWorkerMsg] = useState('Asking the worker to load the window years…');
  const [stepMsg, setStepMsg] = useState('');

  // Once a second: turn counters into rates. This is the lab's own 1 Hz readout.
  useEffect(() => {
    const id = setInterval(() => {
      stats.fps = stats.frames;
      stats.panelCommitsPerSec = stats.panelCommits;
      stats.clockFramesPerSec = stats.clockFrames;
      stats.frames = 0;
      stats.panelCommits = 0;
      stats.clockFrames = 0;
      setRates({ fps: stats.fps, commits: stats.panelCommitsPerSec, clockFrames: stats.clockFramesPerSec });
    }, 1000);
    return () => clearInterval(id);
  }, []);

  // Page frame rate, counted by a plain animation-frame loop.
  useEffect(() => {
    let id = 0;
    const tick = () => {
      stats.frames++;
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    const client = startIntervalsWorker();
    client
      .loadYears(START, START + DURATION)
      .then((r) => setWorkerMsg(`Worker loaded ephemeris years ${r.years.join(', ')}.`))
      .catch((e: Error) => setWorkerMsg(`Worker error: ${e.message}`));
    return () => client.terminate();
  }, []);

  const span = s.windowEndMs - s.windowStartMs;
  const sliderRef = useRef<HTMLInputElement>(null);
  useClockFrame(clock, (t) => {
    const el = sliderRef.current;
    if (el && document.activeElement !== el) el.value = String(Math.round(((t - START) / DURATION) * 1000));
  });
  return (
    <main style={{ padding: 16, maxWidth: 640, margin: '0 auto', color: 'var(--text-primary)', fontFamily: 'var(--font-sans)' }}>
      <h1 style={{ fontWeight: 200, fontSize: 'var(--text-xl)', margin: '0 0 4px' }}>Clock lab</h1>
      <p className="cn-hud" style={{ margin: '0 0 16px' }}>Test page for T2.5 · no science values shown</p>

      <Profiler id="panel" onRender={() => { stats.panelCommits++; }}>
        <StatePanel clock={clock} />
      </Profiler>
      <FrameReadout clock={clock} />

      <div style={box}>
        <p className="cn-hud" style={{ margin: '0 0 8px' }}>Controls</p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
          <button style={btn} onClick={() => (s.playing ? clock.pause() : clock.play())}>{s.playing ? 'Pause' : 'Play'}</button>
          {SPEED_PRESETS.map((v) => (
            <button key={v} style={{ ...btn, borderColor: v === s.speedSimSecPerRealSec ? 'var(--accent-red)' : 'var(--border)' }}
              aria-pressed={v === s.speedSimSecPerRealSec} onClick={() => clock.setSpeed(v)}>{speedLabel[v]}</button>
          ))}
          <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <input type="checkbox" checked={s.loop} onChange={(e) => clock.setLoop(e.target.checked)} /> Loop
          </label>
        </div>
        {/* Uncontrolled on purpose: the thumb follows the frame callback, not the 10 Hz panel state. */}
        <input ref={sliderRef} aria-label="Scrubber" type="range" min={0} max={1000} step={1} style={{ width: '100%', height: 44 }}
          defaultValue={0}
          onChange={(e) => clock.scrub(s.windowStartMs + (Number(e.target.value) / 1000) * span)} />
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
          <button style={btn} onClick={() => {
            const r = clock.stepToNextEvent('sun', 'rise');
            setStepMsg(
              r.status === 'unavailable' ? 'Step to next event: not connected yet (needs core/events.ts, T2.4).'
                : r.status === 'none' ? 'No transition before the window end.'
                : r.status === 'incomplete' ? `Search incomplete (${r.reason.replace('_', ' ')}).`
                : `Moved to ${fmt(r.tMs)}.`,
            );
          }}>Next sunrise</button>
          <span style={{ color: 'var(--text-secondary)', alignSelf: 'center' }}>{stepMsg}</span>
        </div>
      </div>

      <div style={box}>
        <p className="cn-hud" style={{ margin: '0 0 8px' }}>Measured</p>
        <div style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-data)' }}>
          <div>Frames per second: {rates.fps}</div>
          <div>Clock frame callbacks per second: {rates.clockFrames}</div>
          <div>Panel commits per second: {rates.commits}</div>
          <div style={{ color: 'var(--text-secondary)' }}>{workerMsg}</div>
        </div>
      </div>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Lab />
  </StrictMode>,
);
