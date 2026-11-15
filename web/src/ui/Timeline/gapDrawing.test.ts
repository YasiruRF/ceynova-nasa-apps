import { describe, expect, it } from 'vitest';
import { drawChart as drawClearance, summaryLine as clearanceSummary, clearanceAt, type Ctx as ClearanceCtx } from '../ClearanceChart/clearance';
import { drawChart, tableRows, summaryLine, scenarioGaps, type TimelineData, type Ctx } from './timelineLayout';
import type { Interval } from '../../core/types';

function recorder<T>() {
  const ops: { name: string; args: number[]; color: unknown }[] = [];
  const state: Record<string, unknown> = {};
  const ctx = new Proxy(state, {
    get: (target, key: string) => key in target ? target[key] : (...args: number[]) => ops.push({ name: key, args,
      color: key === 'fillRect' ? target.fillStyle : target.strokeStyle }),
    set: (target, key: string, value) => { target[key] = value; return true; },
  }) as T;
  return { ctx, ops };
}
const iv = (startMs: number, endMs: number, state: Interval['state']): Interval =>
  ({ startMs, endMs, state, startsBeforeWindow: false, endsAfterWindow: false });

describe('unavailable chart and timeline spans', () => {
  it('breaks NaN series and resumes with moveTo, including all-missing and exact-knot samples', () => {
    const { ctx, ops } = recorder<ClearanceCtx>();
    const sun = { tMs: [0, 1000, 2000, 3000, 4000], clearanceDeg: [1, 2, NaN, 3, 4] };
    const earth = { ...sun, clearanceDeg: [NaN, NaN, NaN, NaN, NaN] };
    const data = { startMs: 0, endMs: 4000, marginDeg: 0.25, sun, earth };
    drawClearance(ctx, data, 400, 1, { sun: 'sun', earth: 'earth', grid: 'grid', text: 'text', band: 'band', cursor: 'cursor' });
    expect(ops.filter((op) => op.color === 'sun' && ['moveTo', 'lineTo'].includes(op.name)).map((op) => op.name))
      .toEqual(['moveTo', 'lineTo', 'moveTo', 'lineTo']);
    expect(ops.filter((op) => op.color === 'earth' && ['moveTo', 'lineTo'].includes(op.name))).toEqual([]);
    expect(ops.filter((op) => ['moveTo', 'lineTo'].includes(op.name)).every((op) => op.args.every(Number.isFinite))).toBe(true);
    expect(clearanceSummary(data)).toContain('known samples only (gaps unavailable)');
    expect(clearanceSummary(data)).toContain('Earth data unavailable');
    expect(clearanceSummary(data)).not.toMatch(/NaN|Infinity/);
    expect(clearanceAt(sun, 1000)).toBe(2); // no 0 * NaN contamination at a known knot
    expect(clearanceAt(sun, 1500)).toBeNaN();
  });
  it('renders unknown separately, preserves reasons in the accessible table, and unions joint gaps', () => {
    const sunResult = { gaps: [{ startMs: 3000, endMs: 5000, reason: 'ephemeris_gap' as const }] };
    const earthResult = { gaps: [{ startMs: 4000, endMs: 7000, reason: 'terrain_gap' as const }] };
    const gaps = scenarioGaps({ sunResult, earthResult });
    expect(gaps.both).toEqual([{ startMs: 3000, endMs: 5000, reason: 'ephemeris_gap' },
      { startMs: 5000, endMs: 7000, reason: 'terrain_gap' }]);
    const data: TimelineData = { startMs: 0, endMs: 10000, events: [], gaps,
      rows: { sun: [iv(0, 3000, 'blocked'), iv(5000, 10000, 'clear')],
        earth: [iv(0, 4000, 'marginal'), iv(7000, 10000, 'clear')],
        both: [iv(0, 3000, 'blocked'), iv(7000, 10000, 'clear')] } };
    expect(tableRows(data).filter((row) => row.state === 'unknown')).toHaveLength(4);
    expect(tableRows(data).find((row) => row.state === 'unknown')!.note).toBe('Data unavailable: ephemeris gap');
    expect(summaryLine(data)).toContain('Both: 6000 ms known, 4000 ms data unavailable');
    expect(summaryLine(data)).toContain('full-window fraction unavailable');
    const { ctx, ops } = recorder<Ctx>();
    drawChart(ctx, data, 100, 1, { sun: 'sun', earth: 'earth', both: 'both', blocked: 'blocked', cursor: 'cursor' });
    const unknown = ops.filter((op) => op.name === 'fillRect' && op.color === '#73737b');
    expect(unknown).toHaveLength(4);
    expect(unknown[0].args).toEqual([30, 9, 20, 13]);
    const unknownStrokes = ops.filter((op) => op.name === 'lineTo' && op.color === '#e4e4e7');
    expect(unknownStrokes.length).toBeGreaterThan(0); // horizontal pattern differs from marginal diagonal hatch
    expect(sunResult.gaps).toEqual([{ startMs: 3000, endMs: 5000, reason: 'ephemeris_gap' }]);
  });
});
