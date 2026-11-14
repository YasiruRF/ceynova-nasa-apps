import { useEffect, useRef } from 'react';
import type { ClockStore } from '../../core/clock';
import type { Scenario } from '../../core/types';
import { mockClearanceSeries } from '../../mock';
import { MockBadge, SourceTag } from '../components';
import { useClockFrame } from '../useClock';
import {
  CHART_H,
  ClearanceRenderer,
  summaryLine,
  xOf,
  type ClearanceData,
  type Ctx,
  type Palette,
} from './clearanceChart';
import './ClearanceChart.css';

/** Step between clearance samples in ms (1 minute). */
const STEP_MS = 60_000;

function readPalette(el: HTMLElement): Palette {
  const css = getComputedStyle(el);
  const v = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  return {
    sun: v('--data-sun', '#f59e0b'),
    earth: v('--data-earth', '#38bdf8'),
    zero: v('--text-primary', '#ffffff'),
    margin: v('--text-secondary', '#888888'),
    grid: v('--border', '#3a3a40'),
    bg: 'rgba(10,10,12,0)',
  };
}

export interface ClearanceChartProps {
  clock: ClockStore;
  /** null when no site is selected */
  scenario: Scenario | null;
  marginDeg: number;
  /** true while data comes from the mock science layer (T3.0) */
  mock: boolean;
  /** Controls enter/exit visibility animation (defaults to true). */
  open?: boolean;
}

/**
 * Clearance chart (T3.4). Canvas 2D line chart of clearance in degrees for
 * Sun and Earth. Zero line = body exactly on the horizon; ±marginDeg shaded
 * band = marginal zone. Two canvas layers: chart redraws on data/size change;
 * cursor redraws every clock frame.
 */
export function ClearanceChart({ clock, scenario, marginDeg, mock, open = true }: ClearanceChartProps) {
  const stackEl = useRef<HTMLDivElement>(null);
  const chartEl = useRef<HTMLCanvasElement>(null);
  const cursorEl = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<ClearanceRenderer | null>(null);

  // Build ClearanceData from the scenario (or null when no site is selected)
  const data: ClearanceData | null = scenario
    ? {
        startMs: scenario.startMs,
        endMs: scenario.startMs + scenario.durationMs,
        marginDeg,
        sun: mockClearanceSeries('sun', scenario, STEP_MS),
        earth: mockClearanceSeries('earth', scenario, STEP_MS),
      }
    : null;

  // Create the renderer once and keep it alive until the component unmounts
  useEffect(() => {
    const stack = stackEl.current;
    const chart = chartEl.current;
    const cursor = cursorEl.current;
    if (!stack || !chart || !cursor) return;
    const a = chart.getContext('2d');
    const b = cursor.getContext('2d');
    if (!a || !b) return;
    const r = new ClearanceRenderer(a as unknown as Ctx, b as unknown as Ctx, readPalette(stack));
    renderer.current = r;
    const fit = () => {
      const width = Math.floor(stack.clientWidth);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      for (const c of [chart, cursor]) {
        c.width = Math.max(1, Math.round(width * dpr));
        c.height = Math.round(CHART_H * dpr);
      }
      r.resize(0, dpr); // force both layers after the canvas clear from size change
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

  // Push new data into the renderer
  useEffect(() => {
    renderer.current?.setData(data);
    renderer.current?.setTime(clock.getTimeMs());
  }, [data, clock]);

  // Move the cursor every animation frame (outside React)
  useClockFrame(clock, (t) => renderer.current?.setTime(t));

  // Scrub the clock when the user drags across the chart
  const scrub = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!data || e.buttons === 0) return;
    const box = e.currentTarget.getBoundingClientRect();
    const frac = Math.min(1, Math.max(0, (e.clientX - box.left) / box.width));
    clock.scrub(data.startMs + frac * (data.endMs - data.startMs));
  };

  // Position the cursor label (time tooltip) at the pointer x during hover
  const cursorX = data
    ? xOf(clock.getTimeMs(), data, stackEl.current?.clientWidth ?? 1)
    : 0;
  void cursorX; // used only for future tooltip; silences unused-var warning

  return (
    <div className="cc" data-open={open} aria-hidden={!open}>
      <div className="cc-head">
        <span className="cc-head__title">Clearance</span>
        {data && <SourceTag source="derived" />}
        {data && mock && <MockBadge />}
      </div>

      <div
        className="cc-stack"
        ref={stackEl}
        role="img"
        aria-label={data ? summaryLine(data) : 'No site selected.'}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          scrub(e);
        }}
        onPointerMove={scrub}
      >
        <canvas ref={chartEl} className="cc-canvas" />
        <canvas ref={cursorEl} className="cc-canvas" />
        {!data && <p className="cc-empty">Select a site to see clearance</p>}
      </div>

      {data && (
        <>
          <ul className="cc-legend" aria-hidden="true">
            <li>
              <span className="cc-swatch cc-swatch--sun" />
              Sun above terrain horizon
            </li>
            <li>
              <span className="cc-swatch cc-swatch--earth" />
              Line of sight to Earth
            </li>
            <li>
              <span className="cc-swatch cc-swatch--zero" />
              Horizon (0°)
            </li>
          </ul>
          <p className="cc-summary">{summaryLine(data)}</p>
        </>
      )}
    </div>
  );
}
