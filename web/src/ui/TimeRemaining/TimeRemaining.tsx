import { useMemo } from 'react';
import type { ClockStore } from '../../core/clock';
import type { Interval, IntervalsResult, VisState } from '../../core/types';
import { eventsFromIntervals } from '../../core/events';
import { Chip, TimeRemainingChip } from '../components';
import { nextChange } from '../MetricCards/format';
import { useClock } from '../useClock';
import '../workspace.css';
import './TimeRemaining.css';

/** State of a body at `tMs`, from its intervals. Null outside the computed window. */
export function stateAt(intervals: Interval[], tMs: number): VisState | null {
  for (const iv of intervals) if (tMs >= iv.startMs && tMs < iv.endMs) return iv.state;
  return null;
}

export interface TimeRemainingProps {
  clock: ClockStore;
  sun: Interval[];
  earth: Interval[];
  sunResult?: IntervalsResult;
  earthResult?: IntervalsResult;
  marginDeg?: number;
}

/**
 * Time to the next change of state (T3.5). The Sun's countdown is the prominent red chip (Part 7: red is
 * reserved for alerts and this chip); Earth's is a plain chip. The cautious time leads, the range sits
 * beside it, and nothing is shown that the intervals do not contain. Re-renders at about 10 Hz.
 */
export function TimeRemaining({ clock, sun, earth, sunResult, earthResult, marginDeg = 0.5 }: TimeRemainingProps) {
  const { tMs, windowEndMs } = useClock(clock);
  const sRes = useMemo<IntervalsResult>(() => sunResult ?? { intervals: sun, gaps: [] }, [sunResult, sun]);
  const eRes = useMemo<IntervalsResult>(() => earthResult ?? { intervals: earth, gaps: [] }, [earthResult, earth]);

  const row = (body: 'sun' | 'earth') => {
    const list = body === 'sun' ? sun : earth;
    const state = stateAt(list, tMs);
    if (!state) return null;
    if (tMs >= windowEndMs) {
      return { text: `No ${body === 'sun' ? 'change' : 'change'} before the end of the window`, range: null, cautiousMs: null };
    }
    const ev = eventsFromIntervals(body === 'sun' ? sRes : eRes, tMs, windowEndMs, marginDeg);
    return nextChange(body, state, ev, tMs);
  };
  const s = row('sun');
  const e = row('earth');
  if (!s && !e) return <p className="ws-empty">The clock is outside the computed window.</p>;

  return (
    <div className="tr" aria-live="off">
      {s && (
        <div className="tr-item">
          <TimeRemainingChip>{s.text}</TimeRemainingChip>
          {s.range && <span className="tr-range">Range {s.range}</span>}
        </div>
      )}
      {e && (
        <div className="tr-item">
          <Chip>{e.text}</Chip>
          {e.range && <span className="tr-range">Range {e.range}</span>}
        </div>
      )}
    </div>
  );
}
