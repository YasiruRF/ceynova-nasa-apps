import { useEffect, useMemo, useRef } from 'react';
import type { LanderClass, Scenario, Site } from '../../core/types';
import { delayExplorer } from '../../core/scoring';
import { requestFailure } from '../../data/science';
import { ScienceRetry } from '../ScienceRetry';
import { useScience } from '../../data/scienceClient';
import { SourceTag } from '../components';
import { DataTable } from '../DataTable';
import { formatUtc } from '../MoonView/labels';
import { CHART_H, DAY_MS, DelayRenderer, dayAt, layoutFor, summaryLine, tableRows, type Ctx, type DelayPalette } from './delay';
import '../workspace.css';
import './DelayExplorer.css';

const YEAR_DAYS = 365;

function readPalette(el: HTMLElement): DelayPalette {
  const css = getComputedStyle(el);
  const v = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  return {
    sun: v('--data-sun', '#f59e0b'),
    line: v('--text-data', '#ffffff'),
    grid: 'rgba(255,255,255,0.22)',
    text: v('--text-data', '#ffffff'),
    cursor: v('--text-primary', '#ffffff'),
    marker: v('--data-earth', '#38bdf8'),
  };
}

export interface DelayExplorerProps {
  landerClass?: LanderClass;
  site: Site;
  /** Scenario A's start; day 0 of the strip. */
  startMs: number;
  durationMs: number;
  /** Chosen start for scenario B, as days after A. */
  shiftDays: number;
  onShift: (days: number) => void;
}

/**
 * Delay explorer (T3.8). One strip across a year: for every start date, the cautious Sun above terrain
 * horizon share and the longest darkness. The intervals are computed once; each date is an overlap query.
 * Dragging, or the arrow keys, sets scenario B's start. The year of Sun intervals is computed once in the worker.
 */
export function DelayExplorer({ landerClass = 'medium', site, startMs, durationMs, shiftDays, onShift }: DelayExplorerProps) {
  const stackEl = useRef<HTMLDivElement>(null);
  const chartEl = useRef<HTMLCanvasElement>(null);
  const cursorEl = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<DelayRenderer | null>(null);
  const widthRef = useRef(0);

  const science = useScience();
  // One year of Sun intervals, computed once; every start date below is an overlap query on it.
  const yearScenario: Scenario = { siteId: site.id, landerClass, startMs, durationMs: (YEAR_DAYS - 1) * DAY_MS + durationMs };
  const year = science.scenario(yearScenario, ['sun']);
  const error = requestFailure(science, yearScenario, ['sun']);
  const points = useMemo(
    () => (year ? delayExplorer(year.sunResult, { candidateStarts: { startMs, endMs: startMs + YEAR_DAYS * DAY_MS }, durationMs, stepMs: DAY_MS }).points : []),
    [year, startMs, durationMs],
  );
  const day = Math.max(0, Math.min(points.length - 1, shiftDays));

  useEffect(() => {
    const stack = stackEl.current;
    const chart = chartEl.current;
    const cursor = cursorEl.current;
    if (!stack || !chart || !cursor) return;
    const a = chart.getContext('2d');
    const b = cursor.getContext('2d');
    if (!a || !b) return;
    const r = new DelayRenderer(a as unknown as Ctx, b as unknown as Ctx, readPalette(stack));
    renderer.current = r;
    const fit = () => {
      const width = Math.floor(stack.clientWidth);
      widthRef.current = width;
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
    renderer.current?.setPoints(points);
    renderer.current?.setDay(day);
  }, [points, day]);

  useEffect(() => {
    renderer.current?.setDay(day);
  }, [day]);

  const pick = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.buttons === 0) return;
    const box = e.currentTarget.getBoundingClientRect();
    onShift(dayAt(e.clientX - box.left, points.length, layoutFor(widthRef.current)));
  };

  const onKey = (e: React.KeyboardEvent) => {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : e.key === 'PageUp' ? 7 : e.key === 'PageDown' ? -7 : 0;
    if (e.key === 'Home') onShift(0);
    else if (e.key === 'End') onShift(points.length - 1);
    else if (step) onShift(Math.max(0, Math.min(points.length - 1, day + step)));
    else return;
    e.preventDefault();
  };

  const chosen = points[day];
  return (
    <div className="ws-stack de">
      <div className="ws-row">
        <h3 className="ws-h">Delay explorer</h3>
        <SourceTag source="derived" />
      </div>
      {error && <ScienceRetry science={science} scenario={yearScenario} bodies={['sun']} />}
      {!year && !error && <p className="ws-summary" role="status">Computing a year of Sun intervals for this site…</p>}
      <div
        className="de-stack"
        ref={stackEl}
        role="slider"
        tabIndex={0}
        aria-label="Start date of scenario B, in days after scenario A"
        aria-valuemin={0}
        aria-valuemax={Math.max(0, points.length - 1)}
        aria-valuenow={day}
        aria-valuetext={chosen ? `${day} days after A, starting ${formatUtc(chosen.startMs)}` : undefined}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          pick(e);
        }}
        onPointerMove={pick}
        onKeyDown={onKey}
      >
        <canvas ref={chartEl} className="de-canvas" />
        <canvas ref={cursorEl} className="de-canvas" />
      </div>
      <ul className="de-legend">
        <li>
          <span className="de-key de-key--sun" /> Sun above terrain horizon, share of the window
        </li>
        <li>
          <span className="de-key de-key--dark" /> Longest darkness
        </li>
      </ul>
      <p className="ws-summary">{summaryLine(points, day)}</p>
      <DataTable
        caption="Cautious values by start date, one row per week"
        columns={['Days after A', 'Start (UTC)', 'Sun above terrain horizon', 'Longest darkness']}
        rows={tableRows(points, day).map((r) => [r.day, formatUtc(r.startMs), r.share, r.darkness])}
      />
    </div>
  );
}
