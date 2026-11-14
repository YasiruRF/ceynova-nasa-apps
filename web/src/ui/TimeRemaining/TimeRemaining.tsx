import { useMemo } from 'react';
import type { ClockStore } from '../../core/clock';
import type { Interval, VisState } from '../../core/types';
import { mockNextEvents } from '../../mock';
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
}

/**
 * Time to the next change of state (T3.5). The Sun's countdown is the prominent red chip (Part 7: red is
 * reserved for alerts and this chip); Earth's is a plain chip. The cautious time leads, the range sits
 * beside it, and nothing is shown that the intervals do not contain. Re-renders at about 10 Hz.
 */
export function TimeRemaining({ clock, sun, earth }: TimeRemainingProps) {
  const { tMs, windowEndMs } = useClock(clock);
  const events = useMemo(
    () => ({
      sun: (from: number) => mockNextEvents(sun, from, windowEndMs - from),
      earth: (from: number) => mockNextEvents(earth, from, windowEndMs - from),
    }),
    [sun, earth, windowEndMs],
  );

  const row = (body: 'sun' | 'earth') => {
    const list = body === 'sun' ? sun : earth;
    const state = stateAt(list, tMs);
    if (!state) return null;
    return nextChange(body, state, events[body](tMs), tMs);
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
