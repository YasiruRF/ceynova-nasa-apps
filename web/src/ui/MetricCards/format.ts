import type { VisState } from '../../core/types';
import { EVENT_LABEL } from '../TimeControls/timeControls';
import type { EventRange, MetricRange, Metrics } from '../../mock';

/**
 * Wording and arithmetic-free formatting for the metric cards, readouts and time-remaining chip
 * (T3.5, Part 6). Values come in as computed data; this file only turns them into text. The cautious
 * end of every range leads and the range is shown on demand (Part 6 presentation rule).
 */

const MIN_MS = 60_000;
const HOUR_MS = 3_600_000;

/** "45 min", "17 h 30 min", "3 d 4 h". Never rounds a non-zero duration to nothing. */
export function formatDuration(ms: number): string {
  if (!(ms > 0)) return '0 min';
  if (ms < HOUR_MS) {
    const m = Math.max(1, Math.round(ms / MIN_MS));
    return m === 60 ? '1 h' : `${m} min`;
  }
  if (ms < 48 * HOUR_MS) {
    const h = Math.floor(ms / HOUR_MS);
    const m = Math.round((ms - h * HOUR_MS) / MIN_MS);
    return m === 0 || m === 60 ? `${m === 60 ? h + 1 : h} h` : `${h} h ${m} min`;
  }
  const d = Math.floor(ms / (24 * HOUR_MS));
  const h = Math.round((ms - d * 24 * HOUR_MS) / HOUR_MS);
  return h === 0 ? `${d} d` : h === 24 ? `${d + 1} d` : `${d} d ${h} h`;
}

export function formatPercent(fraction: number): string {
  const p = fraction * 100;
  if (p > 0 && p < 1) return '<1%';
  if (p > 99 && p < 100) return '>99%';
  return `${Math.round(p)}%`;
}

export type MetricKind = 'fraction' | 'duration' | 'count';

export function formatValue(kind: MetricKind, v: number): string {
  return kind === 'fraction' ? formatPercent(v) : kind === 'duration' ? formatDuration(v) : String(Math.round(v));
}

/** "62% to 71%", low end first whichever end is cautious. */
export function formatRange(kind: MetricKind, r: MetricRange): string {
  const lo = Math.min(r.cautious, r.optimistic);
  const hi = Math.max(r.cautious, r.optimistic);
  return lo === hi ? formatValue(kind, lo) : `${formatValue(kind, lo)} to ${formatValue(kind, hi)}`;
}

export interface MetricItem {
  key: string;
  label: string;
  /** Cautious value, shown first. */
  value: string;
  /** Range text, shown on demand. */
  range: string;
}

export interface MetricGroup {
  id: 'sun' | 'earth' | 'both';
  title: string;
  items: MetricItem[];
}

function item(key: string, label: string, kind: MetricKind, r: MetricRange): MetricItem {
  return { key, label, value: formatValue(kind, r.cautious), range: formatRange(kind, r) };
}

/**
 * The Part 6 metrics as groups of cards. Fixed vocabulary only: "Sun above terrain horizon",
 * "Line of sight to Earth" and "Both Sun and Earth visible". Darkness is the Sun's outage and
 * blackout is Earth's, as Part 6 states.
 */
export function metricGroups(m: Metrics): MetricGroup[] {
  return [
    {
      id: 'sun',
      title: 'Sun above terrain horizon',
      items: [
        item('sun-fraction', 'Share of the window', 'fraction', m.sun.visibleFraction),
        item('sun-longest', 'Longest continuous period', 'duration', m.sun.longestVisibleMs),
        item('sun-dark', 'Longest darkness', 'duration', m.sun.longestOutageMs),
        item('sun-count', 'Number of darkness periods', 'count', m.sun.outageCount),
      ],
    },
    {
      id: 'earth',
      title: 'Line of sight to Earth',
      items: [
        item('earth-fraction', 'Share of the window', 'fraction', m.earth.visibleFraction),
        item('earth-longest', 'Longest continuous period', 'duration', m.earth.longestVisibleMs),
        item('earth-out', 'Longest blackout', 'duration', m.earth.longestOutageMs),
        item('earth-count', 'Number of blackouts', 'count', m.earth.outageCount),
      ],
    },
    {
      id: 'both',
      title: 'Both Sun and Earth visible',
      items: [
        item('both-fraction', 'Share of the window', 'fraction', m.bothFraction),
        item('both-longest', 'Longest continuous period', 'duration', m.longestBothMs),
        item('neither-fraction', 'Neither visible, share', 'fraction', m.neitherFraction),
        item('neither-longest', 'Longest period with neither', 'duration', m.longestNeitherMs),
      ],
    },
  ];
}

/** One-line text alternative for the cards (web/CLAUDE.md rule 6). */
export function metricsSummary(m: Metrics): string {
  return (
    `Over the window, Sun above terrain horizon for ${formatPercent(m.sun.visibleFraction.cautious)}, ` +
    `line of sight to Earth for ${formatPercent(m.earth.visibleFraction.cautious)}, ` +
    `both Sun and Earth visible for ${formatPercent(m.bothFraction.cautious)} (cautious values).`
  );
}

export interface NextChange {
  /** Headline for the chip, for example "Sunset in 41 h". Null time means there is nothing to count down. */
  text: string;
  /** The range behind the number, shown beside it or on demand. */
  range: string | null;
  /** Cautious time to the change in ms, or null. */
  cautiousMs: number | null;
}

/**
 * Time to the next change of state for one body. The cautious time is the earlier end for a set and the
 * later end for a rise. When no transition was found the text says so and nothing is invented.
 */
export function nextChange(
  body: 'sun' | 'earth',
  state: VisState,
  ev: { rise: EventRange | null; set: EventRange | null },
  nowMs: number,
): NextChange {
  const name = (k: 'rise' | 'set') => (body === 'sun' ? EVENT_LABEL.sun[k].toLowerCase() : EVENT_LABEL.earth[k]);
  if (state === 'marginal') {
    return { text: `${body === 'sun' ? 'Sun' : 'Earth'} within the margin band`, range: null, cautiousMs: null };
  }
  const kind = state === 'clear' ? 'set' : 'rise';
  const e = ev[kind];
  if (!e) return { text: `No ${name(kind)} before the end of the window`, range: null, cautiousMs: null };
  const earliest = Math.max(0, e.earliestMs - nowMs);
  const latest = Math.max(0, e.latestMs - nowMs);
  const cautious = kind === 'set' ? earliest : latest;
  return {
    text: `${name(kind)[0].toUpperCase()}${name(kind).slice(1)} in ${formatDuration(cautious)}`,
    range: earliest === latest ? null : `${formatDuration(earliest)} to ${formatDuration(latest)}`,
    cautiousMs: cautious,
  };
}

export const STATE_LABEL: Record<VisState | 'unknown', string> = {
  clear: 'Clear',
  marginal: 'Marginal',
  blocked: 'Blocked',
  unknown: 'Unknown',
};
