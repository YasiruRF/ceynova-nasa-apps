import { useEffect, useRef } from 'react';
import type { ClockStore } from '../../core/clock';
import { elapsedMs, toElapsed } from '../../core/scenario';
import { CHART_H, ROWS, ROW_LABEL, ROW_SHORT, TimelineRenderer, scenarioGaps, summaryLine, type Ctx, type Palette, type TimelineData } from '../Timeline/timelineLayout';
import { useClockFrame } from '../useClock';
import type { ScenarioResult } from '../../data/science';
import '../Timeline/Timeline.css';

function readPalette(el: HTMLElement): Palette {
  const css = getComputedStyle(el);
  const v = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  return {
    sun: v('--data-sun', '#f59e0b'),
    earth: v('--data-earth', '#38bdf8'),
    both: v('--data-both', '#ffffff'),
    blocked: v('--data-blocked', '#3a3a40'),
    cursor: v('--text-primary', '#ffffff'),
  };
}

/** The scenario's intervals on an elapsed-time axis, T+0 at the left, so A and B line up (Part 8). */
export function elapsedData(r: ScenarioResult): TimelineData {
  return {
    startMs: 0,
    endMs: r.scenario.durationMs,
    rows: { sun: toElapsed(r.sun, r.scenario), earth: toElapsed(r.earth, r.scenario), both: toElapsed(r.both, r.scenario) },
    gaps: Object.fromEntries(Object.entries(scenarioGaps(r)).map(([key, list]) => [key,
      list.map((g) => ({ ...g, startMs: g.startMs - r.scenario.startMs, endMs: g.endMs - r.scenario.startMs })),
    ])),
    events: [],
  };
}

export interface ElapsedStripProps {
  clock: ClockStore;
  label: string;
  result: ScenarioResult | null;
  /** Elapsed time shown by the cursor is measured from this scenario's own start. */
  cursorStartMs: number;
}

/**
 * Three rows (Sun, Earth, both) for one scenario on the shared elapsed axis. Same two-layer drawing as the
 * timeline: the chart layer is redrawn only when the data or the width changes, the cursor follows the clock.
 */
export function ElapsedStrip({ clock, label, result, cursorStartMs }: ElapsedStripProps) {
  const stackEl = useRef<HTMLDivElement>(null);
  const chartEl = useRef<HTMLCanvasElement>(null);
  const cursorEl = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<TimelineRenderer | null>(null);
  const startRef = useRef(cursorStartMs);
  startRef.current = cursorStartMs;

  useEffect(() => {
    const stack = stackEl.current;
    const chart = chartEl.current;
    const cursor = cursorEl.current;
    if (!stack || !chart || !cursor) return;
    const a = chart.getContext('2d');
    const b = cursor.getContext('2d');
    if (!a || !b) return;
    const r = new TimelineRenderer(a as unknown as Ctx, b as unknown as Ctx, readPalette(stack));
    renderer.current = r;
    const fit = () => {
      const width = Math.floor(stack.clientWidth);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      for (const c of [chart, cursor]) {
        c.width = Math.max(1, Math.round(width * dpr));
        c.height = Math.round(CHART_H * dpr);
      }
      r.resize(0, dpr);
      r.resize(width, dpr);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(stack);
    return () => {
      ro.disconnect();
      renderer.current = null;
    };
  }, []);

  useEffect(() => {
    renderer.current?.setData(result ? elapsedData(result) : null);
    renderer.current?.setTime(elapsedMs({ siteId: '', landerClass: 'medium', startMs: cursorStartMs, durationMs: 0 }, clock.getTimeMs()));
  }, [result, clock, cursorStartMs]);

  useClockFrame(clock, (t) => renderer.current?.setTime(t - startRef.current));

  return (
    <div className="cmp-strip">
      <p className="cmp-strip__label">{label}</p>
      <div className="tl-body">
        <div className="tl-labels" aria-hidden="true">
          {ROWS.map((k) => (
            <span key={k} title={ROW_LABEL[k]}>
              {ROW_SHORT[k]}
            </span>
          ))}
        </div>
        <div className="tl-stack" ref={stackEl} style={{ cursor: 'default' }} role="img" aria-label={result ? summaryLine(elapsedData(result)) : 'Calculating scenario'}>
          <canvas ref={chartEl} className="tl-canvas" />
          <canvas ref={cursorEl} className="tl-canvas" />
        </div>
      </div>
    </div>
  );
}
