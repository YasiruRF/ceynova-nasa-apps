import type { DelayPoint } from '../../core/types';
import { classifyDayFull, formatDate, type RankedLaunchWindow, type WindowLimits, type Zone } from '../../core/planner';

const DAY_MS = 86_400_000;
const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export interface WindowHeatmapProps {
  points: DelayPoint[];
  /** Earth for every start day; when absent only the Sun limits colour the bar. */
  earthPoints?: DelayPoint[];
  earthLimit?: { minEarthPct: number; comms: 'dte' | 'relay' };
  limits: WindowLimits;
  startMs: number;
  windows: RankedLaunchWindow[];
  zone: Zone;
}

/**
 * One bar for a year of touchdown dates. Solid = Confirmed, hatched = Possible, dark = Fail, outline = not
 * enough data. The cautious reading decides; Possible means only the optimistic Sun share meets the limit.
 * The numbers under the bar say the same thing in text.
 */
export function WindowHeatmap({ points, earthPoints, earthLimit, limits, startMs, windows, zone }: WindowHeatmapProps) {
  const cls = points.map((p, i) => classifyDayFull({ ...limits, ...earthLimit }, p, earthPoints?.[i]).cls);
  const n = points.length || 1;
  const count = (c: string) => cls.filter((x) => x === c).length;
  const ticks = points.flatMap((p, i) => (new Date(p.startMs).getUTCDate() === 1 ? [{ i, label: MONTH[new Date(p.startMs).getUTCMonth()] }] : []));
  return (
    <figure className="wh">
      <div className="wh-wrap">
        <svg className="wh-svg" viewBox={`0 0 ${n} 24`} preserveAspectRatio="none" role="img"
          aria-label={`Touchdown dates from ${formatDate(startMs, zone)} for a year: ${count('Confirmed')} Confirmed, ${count('Possible')} Possible, ${count('Fail')} Fail`}>
          <defs>
            <pattern id="wh-hatch" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="1.6" height="4" className="wh-hatch" />
            </pattern>
          </defs>
          {cls.map((c, i) => (
            <rect key={i} x={i} y={0} width={1.02} height={24} className="wh-d" data-cls={c} />
          ))}
        </svg>
        {windows.map((w, k) => {
          const i = Math.round((w.startEpochUtc - startMs) / DAY_MS);
          return (
            <span key={w.startEpochUtc} className="wh-mark" style={{ left: `${((i + 0.5) / n) * 100}%` }} title={`Rank ${k + 1}: ${formatDate(w.startEpochUtc, zone)}`}>
              {k + 1}
            </span>
          );
        })}
      </div>
      <div className="wh-ticks" aria-hidden="true">
        {ticks.map((t) => (
          <span key={t.i} style={{ left: `${(t.i / n) * 100}%` }}>{t.label}</span>
        ))}
      </div>
      <figcaption className="wh-key">
        <span><i className="wh-sw" data-cls="Confirmed" /> Confirmed {count('Confirmed')} d</span>
        <span><i className="wh-sw" data-cls="Possible" /> Possible {count('Possible')} d</span>
        <span><i className="wh-sw" data-cls="Fail" /> Fail {count('Fail')} d</span>
        {count('Incomplete') > 0 && <span><i className="wh-sw" data-cls="Incomplete" /> Not enough data {count('Incomplete')} d</span>}
      </figcaption>
      <p className="wh-key">{earthPoints ? 'Colours check the Sun limits and the Earth limit you set, for every start day.' : 'Colours check the Sun limits you set. Earth is not checked for every day.'}</p>
    </figure>
  );
}
