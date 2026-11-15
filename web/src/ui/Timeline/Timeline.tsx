import { useHighlight } from './highlight';
import { useEffect, useRef, useState } from 'react';
import type { ClockStore } from '../../core/clock';
import { MockBadge, SourceTag } from '../components';
import { formatUtc } from '../MoonView/labels';
import { scrubTo } from '../TimeControls/timeControlsLogic';
import { useClockFrame } from '../useClock';
import {
  CHART_H,
  ROWS,
  ROW_LABEL,
  ROW_SHORT,
  TimelineRenderer,
  summaryLine,
  tableRows,
  type Ctx,
  type Palette,
  type TimelineData,
} from './timelineLayout';
import './Timeline.css';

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

export interface TimelineProps {
  clock: ClockStore;
  /** null when no site is selected */
  data: TimelineData | null;
  /** true while the intervals come from the mock science layer (T3.0) */
  mock: boolean;
  /** Controls enter/exit visibility animation (defaults to true). */
  open?: boolean;
  /** Called when the "Show as table" toggle changes. */
  onTableChange?: (open: boolean) => void;
  /** The time controls are a full-width bar: sit above it. */
  bar?: boolean;
}

/**
 * Timeline strips (T3.3). The chart canvas is redrawn only when the data or the width
 * changes; the clock moves a cursor on a second canvas. Dragging scrubs the clock.
 */
export function Timeline({ clock, data, mock, open = true, onTableChange, bar = false }: TimelineProps) {
  const stackEl = useRef<HTMLDivElement>(null);
  const chartEl = useRef<HTMLCanvasElement>(null);
  const cursorEl = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<TimelineRenderer | null>(null);
  const [showTable, setShowTable] = useState(false);
  const hl = useHighlight();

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
    scrubTo(clock, (e.clientX - box.left) / box.width);
  };

  return (
    <div className="tl" data-empty={!data} data-open={open} data-bar={bar} aria-hidden={!open}>
      <div className="tl-head">
        <span className="tl-head__title">Timeline</span>
        {data && <SourceTag source="derived" />}
        {data && mock && <MockBadge />}
        {data && (
          <button
            type="button"
            className="tl-toggle"
            aria-pressed={showTable}
            onClick={() => {
              // Not inside a state updater: the parent's setState must not run while this component renders.
              const next = !showTable;
              setShowTable(next);
              onTableChange?.(next);
            }}
          >
            {showTable ? 'Hide table' : 'Show as table'}
          </button>
        )}
      </div>

      <div className="tl-body">
        <div className="tl-labels" aria-hidden="true">
          {ROWS.map((k) => (
            <span key={k} title={ROW_LABEL[k]}>
              {ROW_SHORT[k]}
            </span>
          ))}
        </div>
        <div
          className="tl-stack"
          ref={stackEl}
          role="img"
          aria-label={data ? summaryLine(data) : 'No site selected.'}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            scrub(e);
          }}
          onPointerMove={scrub}
        >
          <canvas ref={chartEl} className="tl-canvas" />
          <canvas ref={cursorEl} className="tl-canvas" />
          {data && hl && hl.endMs > data.startMs && hl.startMs < data.endMs && (
            <div
              className="tl-highlight"
              aria-hidden="true"
              style={{
                left: `${(Math.max(hl.startMs, data.startMs) - data.startMs) / (data.endMs - data.startMs) * 100}%`,
                width: `${(Math.min(hl.endMs, data.endMs) - Math.max(hl.startMs, data.startMs)) / (data.endMs - data.startMs) * 100}%`,
              }}
            />
          )}
          {!data && <p className="tl-empty">Select a site to see its timeline</p>}
        </div>
      </div>

      {data && (
        <>
          <ul className="tl-legend">
            <li>
              <span className="cn-swatch cn-swatch--clear" /> Clear
            </li>
            <li>
              <span className="cn-swatch cn-hatch" /> Marginal
            </li>
            <li>
              <span className="cn-swatch cn-swatch--blocked" /> Blocked
            </li>
            <li><span className="cn-swatch" style={{ background: 'repeating-linear-gradient(0deg, #73737b 0 3px, #e4e4e7 3px 4px)' }} /> Data unavailable</li>
            <li>▲ rise · ▼ set</li>
          </ul>
          <p className="tl-summary">{summaryLine(data)}</p>
        </>
      )}

      {data && (
        <div className="tl-table-wrap" data-open={showTable} aria-hidden={!showTable}>
          <div className="tl-table">
            <table>
              <caption>Intervals in the window{mock ? ' (mock data)' : ''}</caption>
              <thead>
                <tr>
                  <th scope="col">Row</th>
                  <th scope="col">State</th>
                  <th scope="col">Start</th>
                  <th scope="col">End</th>
                  <th scope="col">Note</th>
                </tr>
              </thead>
              <tbody>
                {tableRows(data).map((r, i) => (
                  <tr key={i}>
                    <td>{ROW_SHORT[r.row]}</td>
                    <td>{r.state}</td>
                    <td>{formatUtc(r.startMs)}</td>
                    <td>{formatUtc(r.endMs)}</td>
                    <td>{r.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
