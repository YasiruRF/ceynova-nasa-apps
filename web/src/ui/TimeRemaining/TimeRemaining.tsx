import type { ClockStore } from '../../core/clock';
import type { CoverageRange, Interval, VisState } from '../../core/types';
import type { BodyState } from '../../data/science';
import { eventsFromIntervals } from '../../core/events';
import { Chip, TimeRemainingChip } from '../components';
import { nextChange } from '../MetricCards/format';
import { useClock } from '../useClock';
import '../workspace.css';
import './TimeRemaining.css';

export function stateAt(intervals: Interval[], tMs: number): VisState | null {
  for (const iv of intervals) if (tMs >= iv.startMs && tMs < iv.endMs) return iv.state;
  return null;
}
export interface TimeRemainingProps {
  clock: ClockStore;
  sun: BodyState;
  earth: BodyState;
  window: CoverageRange;
  marginDeg: number;
}
/** Preserve each body's complete interval/gap partition, including partial availability. */
export function TimeRemaining({ clock, sun, earth, window, marginDeg }: TimeRemainingProps) {
  const { tMs } = useClock(clock);
  const row = (body: 'sun' | 'earth', input: BodyState) => {
    const name = body === 'sun' ? 'Sun' : 'Earth';
    const message = (text: string) => ({ text: `${name}: ${text}`, range: null });
    if (tMs < window.startMs || tMs >= window.endMs) return message('clock outside the computed window.');
    if (input.status === 'loading') return message('calculating intervals...');
    if (input.status === 'error') return message(`computation failed: ${input.message}`);
    if (input.status === 'unavailable') return message(`provider unavailable: ${input.message}`);
    const gap = input.result.gaps.find((g) => tMs >= g.startMs && tMs < g.endMs);
    if (gap) return message(`data unavailable (${gap.reason.replaceAll('_', ' ')}).`);
    const state = stateAt(input.result.intervals, tMs);
    if (!state) return message('invalid scientific coverage: current time is unclassified.');
    return nextChange(body, state, eventsFromIntervals(input.result, tMs, window.endMs, marginDeg), tMs);
  };
  const s = row('sun', sun), e = row('earth', earth);
  return <div className="tr" aria-live="off">
    <div className="tr-item" data-body="sun"><TimeRemainingChip>{s.text}</TimeRemainingChip>
      {s.range && <span className="tr-range">Range {s.range}</span>}</div>
    <div className="tr-item" data-body="earth"><Chip>{e.text}</Chip>
      {e.range && <span className="tr-range">Range {e.range}</span>}</div>
  </div>;
}
