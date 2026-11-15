import type { CommsMode, Reading } from '../../core/planner';
import type { Interval } from '../../core/types';
import { DayBars, Donut } from './graphics';
import './graphics.css';
import './WhereToLand.css';
import './MissionSummary.css';

/** Everything the summary draws, computed by the planner and passed through the workspace. */
export interface SummaryData {
  siteId: string;
  siteName: string;
  tierLabel: string;
  geometric: boolean;
  startMs: number;
  endMs: number;
  reading: Reading | null;
  sun: Interval[];
  earth: Interval[];
  both: Interval[];
  slipBufferDays: number | null;
  transitDays: number;
  comms: CommsMode;
  earthChecked: boolean;
  onCopyBrief?: () => void;
}

const VERDICT = { Confirmed: 'Meets your limits', Possible: 'May meet your limits', Fail: 'Does not meet your limits' } as const;
const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const f = (v: number, unit: string) => `${unit === '%' ? Math.round(v) : v.toFixed(1)} ${unit}`;

/** One limit against the result: a bar with a tick at your limit, and the outcome in words. */
function LimitRow({ c }: { c: Reading['checks'][number] }) {
  const max = c.unit === '%' ? 100 : Math.max(c.limit * 1.5, c.value.cautious * 1.1, 1);
  const pctOf = (v: number) => `${Math.min(100, (v / max) * 100)}%`;
  const ok = c.passCautious;
  return (
    <li className="ms-limit" data-ok={ok}>
      <div className="ms-limit__head">
        <span>{c.label}</span>
        <strong>{ok ? 'Within limit' : c.passOptimistic ? 'Only at the optimistic end' : 'Outside limit'}</strong>
      </div>
      <div className="ms-limit__bar" role="img" aria-label={`${f(c.value.cautious, c.unit)} against ${c.comparison === 'min' ? 'at least' : 'at most'} ${f(c.limit, c.unit)}`}>
        <span className="ms-limit__fill" style={{ width: pctOf(c.value.cautious) }} />
        <span className="ms-limit__tick" style={{ left: pctOf(c.limit) }} />
      </div>
      <small>
        {f(c.value.cautious, c.unit)} against {c.comparison === 'min' ? 'at least' : 'at most'} {f(c.limit, c.unit)}
      </small>
    </li>
  );
}

/** The mission at a glance: verdict, three shares, the stay on a timeline, and what was assumed. */
export function MissionSummary({ data, onClose }: { data: SummaryData; onClose: () => void }) {
  const r = data.reading;
  const days = Math.round((data.endMs - data.startMs) / 86_400_000);
  return (
    <div className="ws-stack ms">
      <div className="ms-head">
        <div>
          <h3 className="ws-h">{data.siteName}</h3>
          <p className="ws-summary">{day(data.startMs)} to {day(data.endMs)} ({days} Earth days)</p>
        </div>
        <button type="button" className="ws-toggle" onClick={onClose}>Close</button>
      </div>

      {r ? (
        <p className="ms-verdict" data-outcome={r.outcome} role="status">{VERDICT[r.outcome]}</p>
      ) : (
        <p className="ws-summary" role="status">Computing the answer...</p>
      )}

      {r && (
        <>
          <div className="ar-donuts">
            <Donut value={r.sunPct.cautious / 100} label="Sun above terrain horizon" tone="sun" />
            <Donut value={r.earthPct.cautious / 100} label="Line of sight to Earth" tone="earth" />
            <Donut value={r.bothPct.cautious / 100} label="Both Sun and Earth visible" tone="both" />
          </div>
          <DayBars sun={data.sun} earth={data.earth} both={data.both} startMs={data.startMs} endMs={data.endMs} />
          <h4 className="ms-h">Your limits</h4>
          <ul className="ms-limits">{r.checks.map((c) => <LimitRow key={c.key} c={c} />)}</ul>
        </>
      )}

      <h4 className="ms-h">What was considered</h4>
      <ul className="ms-notes">
        <li>Cautious values: moments right on the horizon count as hidden.</li>
        <li>{data.earthChecked ? 'Earth line of sight is checked against your limit.' : data.comms === 'relay' ? 'A lunar relay is assumed, so the Earth limit is not checked.' : 'No Earth limit is set.'}</li>
        <li>{data.slipBufferDays === null ? 'Launch slip buffer: not computed.' : `Launch can slip about ${data.slipBufferDays} days and still meet the checked limits.`}</li>
        <li>Transit time of {data.transitDays} days is your assumption, not a trajectory design.</li>
        {data.geometric && <li>Flat horizon: hills are ignored, so these values may be too high.</li>}
        <li>Visibility only. Not a power figure, a radio link or a landing-safety assessment.</li>
      </ul>
      <p className="ws-summary">{data.tierLabel}</p>
      {data.onCopyBrief && <button type="button" className="ef-next" onClick={data.onCopyBrief}>Copy mission brief</button>}
    </div>
  );
}
