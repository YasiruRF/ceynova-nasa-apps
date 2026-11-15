import { useEffect, useRef, useState } from 'react';
import type { ClockStore } from '../../core/clock';
import { SourceTag } from '../components';
import { DataTable } from '../DataTable';
import { Help } from '../Learn/Learn';
import { formatUtc } from '../MoonView/labels';
import { useClockFrame } from '../useClock';
import { CHART_H, drawChart, drawCursor, layoutFor, rangeFor, summaryLine, tableRows, type Ctx, type SkyPalette, type SkyPathData, type SkyZoom } from './plot';
import '../workspace.css';
import '../ClearanceChart/ClearanceChart.css';

function readPalette(el: HTMLElement): SkyPalette {
  const css = getComputedStyle(el);
  const v = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  return {
    sun: v('--data-sun', '#f59e0b'),
    earth: v('--data-earth', '#38bdf8'),
    terrain: 'rgba(255,255,255,0.16)',
    grid: 'rgba(255,255,255,0.22)',
    text: v('--text-data', '#ffffff'),
  };
}

export interface SkyPathProps {
  clock: ClockStore;
  data: SkyPathData | null;
}

/**
 * Sky path plot (T4.5): azimuth across, elevation up, the horizon profile filled, and the Sun and
 * Earth tracks over the window. "Earth close-up" frames Earth's libration loop. The chart layer is
 * redrawn only when the data, zoom or width changes; the clock moves two dots on a second canvas.
 */
export function SkyPath({ clock, data }: SkyPathProps) {
  const stackEl = useRef<HTMLDivElement>(null);
  const chartEl = useRef<HTMLCanvasElement>(null);
  const cursorEl = useRef<HTMLCanvasElement>(null);
  const [zoom, setZoom] = useState<SkyZoom>('all');
  const [width, setWidth] = useState(0);
  const view = useRef<{ draw: (tMs: number) => void } | null>(null);

  useEffect(() => {
    const stack = stackEl.current;
    if (!stack) return;
    const ro = new ResizeObserver(() => setWidth(Math.floor(stack.clientWidth)));
    ro.observe(stack);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const stack = stackEl.current;
    const a = chartEl.current?.getContext('2d') as unknown as Ctx | null;
    const b = cursorEl.current?.getContext('2d') as unknown as Ctx | null;
    view.current = null;
    if (!stack || !a || !b || !chartEl.current || !cursorEl.current || width < 1) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    for (const c of [chartEl.current, cursorEl.current]) {
      c.width = Math.round(width * dpr);
      c.height = Math.round(CHART_H * dpr);
    }
    if (!data) return;
    const palette = readPalette(stack);
    const layout = layoutFor(width);
    const range = rangeFor(data, zoom);
    drawChart(a, data, range, layout, palette, dpr);
    view.current = { draw: (t) => drawCursor(b, data, range, layout, palette, dpr, t) };
    view.current.draw(clock.getTimeMs());
  }, [data, zoom, width, clock]);

  useClockFrame(clock, (t) => view.current?.draw(t));

  return (
    <div className="ws-stack">
      <div className="ws-row">
        {data && <SourceTag source="derived" />}
        <Help id="libration" />
        <Help id="horizon-profile" />
        <button type="button" className="ws-toggle" aria-pressed={zoom === 'earth'} onClick={() => setZoom(zoom === 'earth' ? 'all' : 'earth')} style={{ marginLeft: 'auto' }}>
          {zoom === 'earth' ? 'Whole horizon' : 'Earth close-up'}
        </button>
      </div>
      <div className="cc-stack" ref={stackEl} role="img" aria-label={data ? summaryLine(data) : 'No site selected.'} style={{ height: CHART_H, cursor: 'default' }}>
        <canvas ref={chartEl} className="cc-canvas" />
        <canvas ref={cursorEl} className="cc-canvas" />
        {!data && <p className="cc-empty">Select a site to see its sky path</p>}
      </div>
      {data && (
        <>
          <ul className="cc-legend">
            <li><span className="cc-key cc-key--sun" /> Sun track</li>
            <li><span className="cc-key cc-key--earth" /> Earth track</li>
            <li><span className="cc-key cc-key--band" /> {data.horizon.resolutionM === null ? 'Flat geometric horizon' : 'Terrain horizon profile'}</li>
          </ul>
          <p className="ws-summary">{summaryLine(data)} Dots mark where each body is now. Tracks are disc centres.</p>
          <DataTable
            caption="Azimuth and elevation in degrees, one row per day"
            columns={['Start of day (UTC)', 'Sun az', 'Sun el', 'Earth az', 'Earth el']}
            rows={tableRows(data, formatUtc)}
          />
        </>
      )}
    </div>
  );
}
