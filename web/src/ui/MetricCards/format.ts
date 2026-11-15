import type { EventAvailability, EventRange, Interpretations, MetricsResult, VisState } from '../../core/types';
import { EVENT_LABEL } from '../TimeControls/timeControlsLogic';

/**
 * Wording and arithmetic-free formatting for the metric cards, readouts and time-remaining chip
 * (T3.5, Part 6). Values come in as computed data; this file only turns them into text. The cautious
 * end of every range leads and the range is shown on demand (Part 6 presentation rule).
 */

export { formatDuration, formatPercent } from '../../core/format';
import { formatDuration, formatPercent } from '../../core/format';

export type MetricKind = 'fraction' | 'duration' | 'count';

export function formatValue(kind: MetricKind, v: number): string {
  return kind === 'fraction' ? formatPercent(v) : kind === 'duration' ? formatDuration(v) : String(Math.round(v));
}

/** "62% to 71%", low end first whichever end is cautious. */
export function formatRange(kind: MetricKind, r: Interpretations<number>): string {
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

function item(key: string, label: string, kind: MetricKind, r: Interpretations<number> | null): MetricItem {
  if (!r) return { key, label, value: '—', range: 'Incomplete coverage' };
  return { key, label, value: formatValue(kind, r.cautious), range: formatRange(kind, r) };
}

/**
 * The Part 6 metrics as groups of cards. Fixed vocabulary only: "Sun above terrain horizon",
 * "Line of sight to Earth" and "Both Sun and Earth visible". Darkness is the Sun's outage and
 * blackout is Earth's, as Part 6 states.
 */
export function metricGroups(m: MetricsResult): MetricGroup[] {
  const sun = m.sun.status === 'complete' ? m.sun.values : null;
  const earth = m.earth.status === 'complete' ? m.earth.values : null;
  const comb = m.combined.status === 'complete' ? m.combined.values : null;
  return [
    {
      id: 'sun',
      title: 'Sun above terrain horizon',
      items: [
        item('sun-fraction', 'Share of the window', 'fraction', sun?.visibleFraction ?? null),
        item('sun-longest', 'Longest continuous period', 'duration', sun?.longestVisibleMs ?? null),
        item('sun-dark', 'Longest darkness', 'duration', sun?.longestOutageMs ?? null),
        item('sun-count', 'Number of darkness periods', 'count', sun?.outageCount ?? null),
      ],
    },
    {
      id: 'earth',
      title: 'Line of sight to Earth',
      items: [
        item('earth-fraction', 'Share of the window', 'fraction', earth?.visibleFraction ?? null),
        item('earth-longest', 'Longest continuous period', 'duration', earth?.longestVisibleMs ?? null),
        item('earth-out', 'Longest blackout', 'duration', earth?.longestOutageMs ?? null),
        item('earth-count', 'Number of blackouts', 'count', earth?.outageCount ?? null),
      ],
    },
    {
      id: 'both',
      title: 'Both Sun and Earth visible',
      items: [
        item('both-fraction', 'Share of the window', 'fraction', comb?.bothVisibleFraction ?? null),
        item('both-longest', 'Longest continuous period', 'duration', comb?.longestBothVisibleMs ?? null),
        item('neither-fraction', 'Neither visible, share', 'fraction', comb?.neitherVisibleFraction ?? null),
        item('neither-longest', 'Longest period with neither', 'duration', comb?.longestNeitherVisibleMs ?? null),
      ],
    },
  ];
}

/** One-line text alternative for the cards (web/CLAUDE.md rule 6). */
export function metricsSummary(m: MetricsResult): string {
  const sun = m.sun.status === 'complete' ? formatPercent(m.sun.values.visibleFraction.cautious) : 'incomplete';
  const earth = m.earth.status === 'complete' ? formatPercent(m.earth.values.visibleFraction.cautious) : 'incomplete';
  const both = m.combined.status === 'complete' ? formatPercent(m.combined.values.bothVisibleFraction.cautious) : 'incomplete';
  return (
    `Over the window, Sun above terrain horizon for ${sun}, ` +
    `line of sight to Earth for ${earth}, ` +
    `both Sun and Earth visible for ${both} (cautious values).`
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
  ev: { rise: EventAvailability | EventRange | null; set: EventAvailability | EventRange | null },
  nowMs: number,
): NextChange {
  const name = (k: 'rise' | 'set') => (body === 'sun' ? EVENT_LABEL.sun[k].toLowerCase() : EVENT_LABEL.earth[k]);
  if (state === 'marginal') {
    return { text: `${body === 'sun' ? 'Sun' : 'Earth'} within the margin band`, range: null, cautiousMs: null };
  }
  const kind = state === 'clear' ? 'set' : 'rise';
  const raw = ev[kind];
  if (raw && 'status' in raw) {
    if (raw.status === 'incomplete') {
      return { text: `Next ${name(kind)} unavailable (${raw.reason.replace('_', ' ')})`, range: null, cautiousMs: null };
    }
    if (raw.status === 'none') {
      return { text: `No ${name(kind)} before the end of the window`, range: null, cautiousMs: null };
    }
  }
  const e = raw && 'status' in raw ? raw.event : raw;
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
