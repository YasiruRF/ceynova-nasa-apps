import { useState } from 'react';
import type { LanderClass, MetricsResult, Site } from '../../core/types';
import type { PlannerState } from '../../core/planner';
import { DelayExplorer } from '../DelayExplorer/DelayExplorer';
import { metricsSummary } from '../MetricCards/format';
import '../workspace.css';

const DAY_MS = 86_400_000;
const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Step 4: a plain summary of the answer plus a link that restores it. */
export function Brief({ site, metrics, startMs, durationMs, limits, permalink }: {
  site: Site; metrics: MetricsResult | null; startMs: number; durationMs: number;
  limits: PlannerState; permalink: () => string;
}) {
  const [note, setNote] = useState<string | null>(null);
  const days = Math.round(durationMs / DAY_MS);
  const copy = () =>
    (navigator.clipboard?.writeText(permalink()) ?? Promise.reject()).then(
      () => setNote('Link copied. It restores this site, date and length.'),
      () => setNote('Copy was blocked by the browser. Copy the address bar instead.'),
    );
  return (
    <div className="ws-stack jr-brief">
      <h3 className="ws-h">{site.name}</h3>
      <p className="ws-summary">{day(startMs)} to {day(startMs + durationMs)} ({days} Earth days)</p>
      <p className="ws-summary">{metrics ? metricsSummary(metrics) : 'Computing the answer...'}</p>
      <p className="ef-note">
        Your limits: Sun at least {limits.minSunPct}% of the time, no more than {limits.maxDarknessHrs} h without Sun, Earth at least {limits.minEarthPct}% of the time.
        These are your own planning limits, not NASA values.
      </p>
      <p className="ef-caveat">Visibility results only. Not a power figure, a radio link or a landing-safety assessment.</p>
      <button type="button" className="ef-next" onClick={copy}>Copy link</button>
      {note && <p className="ef-note" role="status">{note}</p>}
    </div>
  );
}

/** Side trip: how sensitive is the plan to the start date. Picking a day loads it and returns to the answer. */
export function DatesTrip({ landerClass, site, startMs, durationMs, onPick }: {
  landerClass: LanderClass; site: Site; startMs: number; durationMs: number; onPick: (startMs: number) => void;
}) {
  const [shift, setShift] = useState(0);
  const picked = startMs + shift * DAY_MS;
  return (
    <div className="ws-stack">
      <p className="ws-summary">Each day is a possible start date. Drag the marker, or use the arrow keys, then use that date.</p>
      <DelayExplorer landerClass={landerClass} site={site} startMs={startMs} durationMs={durationMs} shiftDays={shift} onShift={setShift} />
      <button type="button" className="ef-next" onClick={() => onPick(picked)}>Use {day(picked)}</button>
    </div>
  );
}
