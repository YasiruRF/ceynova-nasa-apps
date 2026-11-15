import type { ClockStore } from '../../core/clock';
import type { Scenario } from '../../core/types';
import type { ScienceStore } from '../../data/science';
import { MARGIN_DEG } from '../../core/config';
import { tierOf } from '../../data/science';
import { TimeRemaining } from '../TimeRemaining/TimeRemaining';

/** The Workspace handoff: never reconstruct a partition from interval arrays. */
export function ScienceCountdown({ clock, science, scenario, onRetry }: {
  clock: ClockStore; science: ScienceStore; scenario: Scenario; onRetry?: () => void;
}) {
  const sun = science.bodyState(scenario, 'sun'), earth = science.bodyState(scenario, 'earth');
  const h = science.horizonState(scenario.siteId, scenario.landerClass);
  const retry = sun.status === 'error' || earth.status === 'error'
    || (sun.status === 'ready' && sun.result.gaps.length > 0)
    || (earth.status === 'ready' && earth.result.gaps.length > 0)
    || (h.status === 'ready' && h.profile.resolutionM === null);
  return <>
    <TimeRemaining clock={clock} sun={sun} earth={earth}
      window={{ startMs: scenario.startMs, endMs: scenario.startMs + scenario.durationMs }}
      marginDeg={h.status === 'ready' ? MARGIN_DEG[tierOf(h.profile)] : 0} />
    {h.status === 'loading' && <p role="status">Loading selected horizon...</p>}
    {h.status === 'ready' && h.reason && <p className="ws-note">{h.reason}</p>}
    {retry && <button type="button" className="ws-btn" onClick={() => {
      science.retry(scenario); onRetry?.();
    }}>Retry scientific data</button>}
  </>;
}
