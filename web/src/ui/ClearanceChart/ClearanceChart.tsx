import { useEffect, useRef } from 'react';
import type { ClockStore } from '../../core/clock';
import { MockBadge, SourceTag } from '../components';
import { Help } from '../Learn/Learn';
import { DataTable } from '../DataTable';
import { formatUtc } from '../MoonView/labels';
import { scrubTo } from '../TimeControls/timeControlsLogic';
import { useClockFrame } from '../useClock';
import {
  CHART_H,
  ClearanceRenderer,
  GUTTER,
  summaryLine,
  tableRows,
  type ClearanceData,
  type ClearancePalette,
  type Ctx,
} from './clearance';
import '../workspace.css';
import './ClearanceChart.css';

function readPalette(el: HTMLElement): ClearancePalette {
  const css = getComputedStyle(el);
  const v = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  return {
    sun: v('--data-sun', '#f59e0b'),
    earth: v('--data-earth', '#38bdf8'),
    grid: 'rgba(255,255,255,0.22)',
    text: v('--text-data', '#ffffff'),
    band: 'rgba(255,255,255,0.10)',
    cursor: v('--text-primary', '#ffffff'),
  };
}

export interface ClearanceChartProps {
  clock: ClockStore;
  /** null when no site is selected */
  data: ClearanceData | null;
  /** true while the series come from the mock science layer (T3.0) */
  mock: boolean;
}

/**
 * Clearance chart (T3.4): elevation minus the terrain horizon for the Sun and for line of sight to
 * Earth. The chart layer is redrawn only when the data or the width changes; the clock moves a cursor
 * on a second canvas, and dragging scrubs the clock.
 */
export function ClearanceChart({ clock, data, mock }: ClearanceChartProps) {
  const stackEl = useRef<HTMLDivElement>(null);
  const chartEl = useRef<HTMLCanvasElement>(null);
  const cursorEl = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<ClearanceRenderer | null>(null);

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
      r.resize(0, dpr); // the canvases were just cleared by the size change, so force both layers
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
    renderer.current?.setData(data);
    renderer.current?.setTime(clock.getTimeMs());
  }, [data, clock]);

  useClockFrame(clock, (t) => renderer.current?.setTime(t));

  const scrub = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!data || e.buttons === 0) return;
    const box = e.currentTarget.getBoundingClientRect();
    // The plot starts after the axis labels, so map the pointer onto the plot width only.
    scrubTo(clock, Math.min(1, Math.max(0, (e.clientX - box.left - GUTTER) / Math.max(1, box.width - GUTTER - 6))));
  };

  return (
    <div className="ws-stack cc">
      <div className="ws-row">
        {data && <SourceTag source="derived" />}
        <Help id="horizon-profile" />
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
        {!data && <p className="cc-empty">Select a site to see its clearance</p>}
      </div>

      {data && (
        <>
          <ul className="cc-legend">
            <li>
              <span className="cc-key cc-key--sun" /> Sun above terrain horizon
            </li>
            <li>
              <span className="cc-key cc-key--earth" /> Line of sight to Earth
            </li>
            <li>
              <span className="cc-key cc-key--band" /> Marginal band (within {data.marginDeg}&deg; of zero)
            </li>
          </ul>
          <p className="ws-summary">{summaryLine(data)}</p>
          <DataTable
            caption={`Clearance in degrees, one row per day${mock ? ' (mock data)' : ''}`}
            columns={['Start of day (UTC)', 'Sun', 'Earth']}
            rows={tableRows(data).map((r) => [formatUtc(r.tMs), Number.isFinite(r.sunDeg) ? `${r.sunDeg.toFixed(2)}°` : 'Data unavailable', Number.isFinite(r.earthDeg) ? `${r.earthDeg.toFixed(2)}°` : 'Data unavailable'])}
          />
        </>
      )}
    </div>
  );
}
