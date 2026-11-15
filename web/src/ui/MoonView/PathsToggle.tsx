import { useEffect, useRef, useState } from 'react';
import './PathsToggle.css';

type Side = 'left' | 'right';
const BOX_W = 208;

/** Which side of the screen has less panel on it, measured from the panels that are really there. */
export function freerSide(rects: Array<{ left: number; right: number }>, viewportW: number): Side {
  let left = 0, right = 0;
  for (const r of rects) {
    const w = Math.max(0, r.right - r.left);
    if ((r.left + r.right) / 2 < viewportW / 2) left += w;
    else right += w;
  }
  return left <= right ? 'left' : 'right';
}

export interface PathsToggleProps {
  checked: boolean;
  onChange: (on: boolean) => void;
  /** Anything that can move the panels; the box re-checks which side is free when it changes. */
  watch: unknown;
  /** Optional legend lines shown when checked; defaults to the Moon-scale Sun, Earth and Moon orbit key. */
  legend?: Array<{ tone: 'sun' | 'earth' | 'moon'; label: string }>;
  /** Optional secondary checkbox toggles rendered inside the same box. */
  extraToggles?: Array<{
    label: string;
    checked: boolean;
    onChange: (on: boolean) => void;
    title?: string;
  }>;
  /** Optional user-pin placement controls (hidden in System scale). */
  pinning?: {
    active: boolean;
    count: number;
    max: number;
    notice: string | null;
    onToggle: () => void;
    onClear?: () => void;
  };
  comparing?: {
    active: boolean;
    count: number;
    onClick: () => void;
  };
}

const DEFAULT_LEGEND: Array<{ tone: 'sun' | 'earth' | 'moon'; label: string }> = [
  { tone: 'sun', label: 'Sun: where it has been and will be' },
  { tone: 'earth', label: 'Earth' },
  { tone: 'moon', label: 'Moon orbit (schematic)' },
];

/**
 * The "Show paths" box. It sits on whichever side has more free space and glides across when panels open, close or
 * move, so it never covers a panel.
 */
export function PathsToggle({ checked, onChange, watch, extraToggles, pinning }: PathsToggleProps) {
  const [side, setSide] = useState<Side>('right');
  const [narrow, setNarrow] = useState(false);
  const timer = useRef(0);

  useEffect(() => {
    const measure = () => {
      const rects = [...document.querySelectorAll<HTMLElement>('.cn-floating-panel:not([data-exiting="true"])')]
        .filter((el) => getComputedStyle(el.parentElement as HTMLElement).visibility !== 'hidden')
        .map((el) => el.getBoundingClientRect());
      setSide(freerSide(rects, window.innerWidth));
      setNarrow(window.innerWidth <= 640);
    };
    const soon = () => {
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(measure, 140);
    };
    measure();
    // Panels glide for about half a second; look again once they have settled.
    const settle = window.setTimeout(measure, 650);
    window.addEventListener('resize', soon);
    const layer = document.querySelector('.cn-panel-layer');
    const mo = new MutationObserver(soon);
    if (layer) mo.observe(layer, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'data-exiting', 'data-open'] });
    return () => {
      window.clearTimeout(settle);
      window.clearTimeout(timer.current);
      window.removeEventListener('resize', soon);
      mo.disconnect();
    };
  }, [watch]);

  const x = narrow || side === 'left' ? 12 : Math.max(12, window.innerWidth - BOX_W - 16);
  const y = narrow ? 64 : side === 'left' ? 80 : 128;
  return (
    <div className="mv-paths" data-side={side} style={{ transform: `translate3d(${x}px, ${y}px, 0)`, width: BOX_W }}>
      <label className="mv-paths__row">
        <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        <span className="mv-paths__box" aria-hidden="true" />
        <span className="mv-paths__label">Show paths</span>
      </label>
      {extraToggles?.map((toggle) => (
        <label key={toggle.label} className="mv-paths__row" style={{ marginTop: 8 }} title={toggle.title}>
          <input
            type="checkbox"
            checked={toggle.checked}
            onChange={(e) => toggle.onChange(e.target.checked)}
          />
          <span className="mv-paths__box" aria-hidden="true" />
          <span className="mv-paths__label">{toggle.label}</span>
        </label>
      ))}
      {pinning && (
        <div className="mv-paths__pins">
          <button
            type="button"
            className="mv-paths__pinbtn"
            aria-pressed={pinning.active}
            onClick={pinning.onToggle}
            title="Toggle pin placement (or Shift+click on the Moon)"
          >
            {pinning.active ? 'Done pinning' : `Drop pin (${pinning.count}/${pinning.max})`}
          </button>
          {pinning.count > 0 && pinning.onClear && (
            <button type="button" className="mv-paths__clear" onClick={pinning.onClear}>
              Clear
            </button>
          )}
          {pinning.notice && <p className="mv-paths__notice" role="status">{pinning.notice}</p>}
          {pinning.active && !pinning.notice && (
            <p className="mv-paths__hint">Click anywhere on the Moon</p>
          )}
        </div>
      )}
    </div>
  );
}

/** The same controls as the floating box, as one row inside the play bar. */
export function PathsBar({ checked, onChange, legend = DEFAULT_LEGEND, extraToggles, pinning, comparing }: Omit<PathsToggleProps, 'watch'>) {
  return (
    <div className="tc-toggles" role="group" aria-label="View options">
      <label className="tc-toggle" data-on={checked}>
        <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        Show paths
      </label>
      {checked && (
        <span className="tc-key">
          {legend.map((item) => <span key={item.tone}><i data-b={item.tone} />{item.label}</span>)}
        </span>
      )}
      {extraToggles?.map((t) => (
        <label key={t.label} className="tc-toggle" data-on={t.checked} title={t.title}>
          <input type="checkbox" checked={t.checked} onChange={(e) => t.onChange(e.target.checked)} />
          {t.label}
        </label>
      ))}
      {pinning && (
        <>
          <button type="button" className="tc-seg" aria-pressed={pinning.active} onClick={pinning.onToggle} title="Toggle pin placement (or Shift+click on the Moon)">
            {pinning.active ? 'Done pinning' : `Drop pin (${pinning.count}/${pinning.max})`}
          </button>
          {pinning.count > 0 && pinning.onClear && <button type="button" className="tc-seg" onClick={pinning.onClear}>Clear pins</button>}
          {pinning.notice && <span className="tc-key" role="status">{pinning.notice}</span>}
          {pinning.active && !pinning.notice && <span className="tc-key">Click anywhere on the Moon</span>}
        </>
      )}
      {comparing && (
        <button type="button" className="tc-seg" aria-pressed={comparing.active} onClick={comparing.onClick} title="Pick 2 to 4 pins on the Moon and compare them side by side">
          {comparing.active ? 'Done picking' : comparing.count >= 2 ? `Compare pins (${comparing.count})` : 'Compare pins'}
        </button>
      )}
    </div>
  );
}
