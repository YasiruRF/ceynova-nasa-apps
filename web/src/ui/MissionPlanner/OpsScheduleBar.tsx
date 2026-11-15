import { OPS_CONDITION, OPS_LABEL, formatTime, type OpsScheduleSummary, type OpsState, type Zone } from '../../core/planner';

export interface OpsScheduleBarProps {
  schedule: OpsScheduleSummary;
  startMs: number;
  endMs: number;
  maxDarknessHours: number;
  /** True once the window is loaded on the clock; segments then move the clock to their start. */
  loaded: boolean;
  onSeek: (ms: number) => void;
  zone: Zone;
}

const STATES: OpsState[] = ['nominal', 'autonomous', 'battery', 'hibernation'];
const f1 = (v: number) => (Math.round(v * 10) / 10).toString();

/** The stay as four states in order. A segment that is darkness longer than the thermal limit is outlined and marked. */
export function OpsScheduleBar({ schedule, startMs, endMs, maxDarknessHours, loaded, onSeek, zone }: OpsScheduleBarProps) {
  const span = endMs - startMs;
  return (
    <figure className="ob">
      <div className="ob-bar" role="group" aria-label="Surface operations schedule, cautious reading">
        {schedule.segments.map((g) => {
          const hours = (g.endMs - g.startMs) / 3_600_000;
          const over = (g.state === 'hibernation' || g.state === 'battery') && hours > maxDarknessHours;
          return (
            <button
              key={g.startMs}
              type="button"
              className="ob-seg"
              data-state={g.state}
              data-over={over}
              style={{ left: `${((g.startMs - startMs) / span) * 100}%`, width: `${((g.endMs - g.startMs) / span) * 100}%` }}
              disabled={!loaded}
              aria-label={`${OPS_LABEL[g.state]}, ${formatTime(g.startMs, zone)} to ${formatTime(g.endMs, zone)}, ${f1(hours)} hours${over ? ', longer than your thermal limit' : ''}`}
              title={`${OPS_LABEL[g.state]}: ${f1(hours)} h`}
              onClick={() => onSeek(g.startMs)}
            />
          );
        })}
      </div>
      <div className="ob-axis" aria-hidden="true">
        <span>T+0</span>
        <span>T+{f1(span / 86_400_000 / 2)} d</span>
        <span>T+{f1(span / 86_400_000)} d</span>
      </div>
      <ul className="ob-legend">
        {STATES.map((s) => (
          <li key={s}>
            <i className="ob-sw" data-state={s} aria-hidden="true" />
            <span>
              <strong>{OPS_LABEL[s]}</strong>: {f1(schedule.stateDurationsHours[s])} h
              <span className="ob-cond">{OPS_CONDITION[s]}</span>
            </span>
          </li>
        ))}
      </ul>
      {!loaded && <figcaption className="ob-hint">Load this window to move the clock from a segment.</figcaption>}
    </figure>
  );
}
