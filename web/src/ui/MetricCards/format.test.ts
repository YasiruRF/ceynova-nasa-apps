import { describe, expect, it } from 'vitest';
import { mockIntervals, mockMetrics, mockNextEvents } from '../../test/synthetic';
import { FORBIDDEN_WORDS } from '../MethodPanel/methodContent';
import { formatDuration, formatPercent, formatRange, metricGroups, metricsSummary, nextChange } from './format';

const H = 3_600_000;
const DAY = 24 * H;

describe('formatDuration', () => {
  it.each([
    [0, '0 min'],
    [20_000, '1 min'],
    [45 * 60_000, '45 min'],
    [17.5 * H, '17 h 30 min'],
    [5 * H, '5 h'],
    [59.99 * 60_000, '1 h'],
    [3 * DAY + 4 * H, '3 d 4 h'],
    [2 * DAY, '2 d'],
  ])('%s ms reads %s', (ms, text) => {
    expect(formatDuration(ms)).toBe(text);
  });
});

describe('formatPercent', () => {
  it('never shows a small non-zero share as 0 or a near-full share as 100', () => {
    expect(formatPercent(0)).toBe('0%');
    expect(formatPercent(0.004)).toBe('<1%');
    expect(formatPercent(0.996)).toBe('>99%');
    expect(formatPercent(1)).toBe('100%');
    expect(formatPercent(0.624)).toBe('62%');
  });
});

describe('formatRange', () => {
  it('writes the low end first whichever end is cautious', () => {
    expect(formatRange('fraction', { cautious: 0.5, optimistic: 0.7 })).toBe('50% to 70%');
    expect(formatRange('duration', { cautious: 5 * H, optimistic: 2 * H })).toBe('2 h to 5 h');
    expect(formatRange('count', { cautious: 3, optimistic: 3 })).toBe('3');
  });
});

const START = Date.UTC(2026, 10, 14);
const scenario = { siteId: 'shackleton_rim', landerClass: 'medium' as const, startMs: START, durationMs: 28 * DAY };
const sun = mockIntervals('sun', scenario, 0.25);
const earth = mockIntervals('earth', scenario, 0.25);
const metrics = mockMetrics(sun, earth, scenario.durationMs);

describe('metric groups', () => {
  const groups = metricGroups(metrics);
  it('covers the Part 6 per-body and combined metrics', () => {
    expect(groups.map((g) => g.id)).toEqual(['sun', 'earth', 'both']);
    expect(groups.flatMap((g) => g.items)).toHaveLength(12);
  });
  it('leads with the cautious value and keeps the range for later', () => {
    const f = groups[0].items[0];
    const sunVF = metrics.sun.status === 'complete' ? metrics.sun.values.visibleFraction : null;
    expect(sunVF).not.toBeNull();
    expect(f.value).toBe(formatPercent(sunVF!.cautious));
    expect(f.range).toBe(formatRange('fraction', sunVF!));
  });
  it('uses only the fixed vocabulary', () => {
    const text = JSON.stringify(groups).toLowerCase() + metricsSummary(metrics).toLowerCase();
    for (const w of FORBIDDEN_WORDS) expect(text).not.toContain(w);
    expect(JSON.stringify(groups)).toMatch(/Both Sun and Earth visible/);
  });
});

describe('nextChange', () => {
  const now = START + 2 * DAY;
  it('counts to a set when clear, using the earlier end as the cautious time', () => {
    const r = nextChange('sun', 'clear', { rise: null, set: { kind: 'set', earliestMs: now + 3 * H, latestMs: now + 4 * H } }, now);
    expect(r.text).toBe('Sunset in 3 h');
    expect(r.range).toBe('3 h to 4 h');
    expect(r.cautiousMs).toBe(3 * H);
  });
  it('counts to a rise when blocked, using the later end as the cautious time', () => {
    const r = nextChange('earth', 'blocked', { set: null, rise: { kind: 'rise', earliestMs: now + 5 * H, latestMs: now + 6 * H } }, now);
    expect(r.text).toBe('Earthrise in 6 h');
  });
  it('invents nothing when no event was found', () => {
    const r = nextChange('sun', 'clear', { rise: null, set: null }, now);
    expect(r.cautiousMs).toBeNull();
    expect(r.text).toBe('No sunset before the end of the window');
  });
  it('does not count down while marginal and never goes negative', () => {
    expect(nextChange('sun', 'marginal', { rise: null, set: null }, now).cautiousMs).toBeNull();
    const late = nextChange('sun', 'clear', { rise: null, set: { kind: 'set', earliestMs: now - H, latestMs: now - H / 2 } }, now);
    expect(late.cautiousMs).toBe(0);
  });
  it('works on the real mock events', () => {
    const ev = mockNextEvents(sun, START, scenario.durationMs);
    const r = nextChange('sun', 'clear', ev, START);
    expect(r.text.length).toBeGreaterThan(0);
  });
});
