/** Part05 next-event ranges, preserving T2.3 coverage and root-found boundaries. */
import type { NextEventFinder } from './clock';
import { partitionIntervals, summarizeCoverage, validateWindow, type PartitionPiece } from './intervalPartition';
import { intervals } from './visibility';
import type { BodyName, EventAvailability, EventRange, Interval, IntervalsResult, NextEventsDependencies, NextEventsResult, VisibilityEventKind } from './types';

/** Join only contiguous same-state pieces; never join through a gap or mutate the source. */
function coalesce(pieces: PartitionPiece[]): PartitionPiece[] {
  const out: PartitionPiece[] = [];
  for (const p of pieces) {
    const previous = out[out.length - 1];
    if (p.kind === 'known' && previous?.kind === 'known' && previous.state === p.state && previous.endMs === p.startMs) {
      out[out.length - 1] = { ...previous, endMs: p.endMs, endBoundary: p.endBoundary, endsAfterWindow: p.endsAfterWindow };
    } else out.push({ ...p });
  }
  return out;
}

/**
 * Pure extraction from a validated interval/gap partition. searchEndMs is ABSOLUTE and exclusive.
 * Both entry points require fromMs < searchEndMs; empty/reversed searches are RangeError.
 * Candidates must start strictly after fromMs and have known predecessor/successor states.
 * A gap blocks later "next" claims per kind, but never invalidates an earlier confirmed event.
 */
export function eventsFromIntervals(
  result: IntervalsResult, fromMs: number, searchEndMs: number, marginDeg: number,
): NextEventsResult {
  if (!Number.isFinite(marginDeg) || marginDeg < 0) throw new RangeError('margin must be finite and nonnegative');
  const window = { startMs: fromMs, endMs: searchEndMs };
  const pieces = coalesce(partitionIntervals(result, window));
  const coverage = summarizeCoverage(pieces.filter((p) => p.kind === 'known'), window);
  const outcomes: Partial<Record<VisibilityEventKind, EventAvailability>> = {};
  const record = (kind: VisibilityEventKind, value: EventAvailability) => { outcomes[kind] ??= value; };
  const incomplete = (reason: Extract<EventAvailability, { status: 'incomplete' }>['reason']): EventAvailability =>
    ({ status: 'incomplete', event: null, reason });
  const found = (kind: VisibilityEventKind, earliestMs: number, latestMs: number): EventAvailability =>
    ({ status: 'found', event: { kind, earliestMs, latestMs } });

  pieces.forEach((p, i) => {
    if (p.kind === 'gap') {
      record('rise', incomplete('data_gap')); record('set', incomplete('data_gap'));
      return;
    }
    // This also skips an ongoing band whose original start was clipped to fromMs.
    if (p.startMs <= fromMs) return;
    const before = pieces[i - 1], after = pieces[i + 1];
    if (p.state === 'marginal') {
      if (before?.kind !== 'known' || before.state === 'marginal') return;
      const kind = before.state === 'blocked' ? 'rise' : 'set';
      if (!after) { record(kind, incomplete('clipped_transition')); return; }
      if (after.kind === 'gap') { record(kind, incomplete('data_gap')); return; }
      const target = kind === 'rise' ? 'clear' : 'blocked';
      if (after.state === target) record(kind, found(kind, p.startMs, p.endMs));
      // Returning to the original state is an excursion, not a completed transition.
    } else if (before?.kind === 'known' && before.state !== 'marginal' && before.state !== p.state) {
      const kind = p.state === 'clear' ? 'rise' : 'set';
      record(kind, marginDeg === 0 ? found(kind, p.startMs, p.startMs) : incomplete('unresolved_transition'));
    }
  });
  return { fromMs, searchEndMs, coverage,
    rise: outcomes.rise ?? { status: 'none', event: null },
    set: outcomes.set ?? { status: 'none', event: null } };
}

/** No global site/sampler: use T2.3 exactly once and retain its missing-data information.
 * Validate the moving search and stable anchor before any T2.3 computation.
 */
export function nextEvents(
  body: BodyName, fromMs: number, searchEndMs: number, deps: NextEventsDependencies,
): NextEventsResult {
  validateWindow({ startMs: fromMs, endMs: searchEndMs });
  validateWindow({ startMs: deps.scenario.startMs, endMs: searchEndMs });
  if (deps.scenario.startMs > fromMs) throw new RangeError('observation start must not follow fromMs');
  // Preserve the same root grid across clock jumps; clip afterwards rather than re-solving an ongoing root.
  const result = intervals(body, { ...deps.scenario, durationMs: searchEndMs - deps.scenario.startMs },
    deps.horizon, deps.marginDeg, deps.visibility);
  return eventsFromIntervals(result, fromMs, searchEndMs, deps.marginDeg);
}

/** Every rise and set in a list of intervals, in time order (for timeline markers). */
export function allEvents(intervalsList: Interval[]): EventRange[] {
  const out: EventRange[] = [];
  for (let i = 1; i < intervalsList.length - 1; i++) {
    const iv = intervalsList[i];
    const before = intervalsList[i - 1];
    const after = intervalsList[i + 1];
    if (iv.state !== 'marginal' || before.endMs !== iv.startMs || after.startMs !== iv.endMs) continue;
    if (before.state === 'blocked' && after.state === 'clear') out.push({ kind: 'rise', earliestMs: iv.startMs, latestMs: iv.endMs });
    else if (before.state === 'clear' && after.state === 'blocked') out.push({ kind: 'set', earliestMs: iv.startMs, latestMs: iv.endMs });
  }
  return out;
}

/** Event finder for the clock's "step to next event" (CONTRACTS section 7). */
export function eventFinder(lists: Record<BodyName, IntervalsResult>, marginDeg: number): NextEventFinder {
  return (body, kind, fromMs, limitMs) => eventsFromIntervals(lists[body], fromMs, limitMs, marginDeg)[kind];
}
