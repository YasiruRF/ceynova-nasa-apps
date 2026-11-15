import type { ClockStore } from '../../core/clock';
import { availableSample } from '../../data/ephemerisYears';
import { tierOf } from '../../data/science';
import { MARGIN_DEG } from '../../core/config';
import type { HorizonProfile, Site } from '../../core/types';
import { SourceTag } from '../components';
import { Help } from '../Learn/Learn';
import { STATE_LABEL } from '../MetricCards/format';
import { useClock } from '../useClock';
import { readoutForProfile, formatAz, formatSigned, type Readout } from './readoutData';
import '../workspace.css';
import './Readouts.css';

export interface ReadoutsProps {
  clock: ClockStore;
  site: Site;
  /** The canonical validated horizon, including explicit geometric profiles; null while loading. */
  horizon: HorizonProfile | null;
  ephemerisReady: boolean;
}

function read(clockMs: number, site: Site, horizon: HorizonProfile): Readout | null {
  const sample = availableSample(clockMs);
  if (!sample) return null;
  return readoutForProfile(sample, site, horizon);
}

const ROWS = [
  { body: 'sun', label: 'Sun above terrain horizon' },
  { body: 'earth', label: 'Line of sight to Earth' },
] as const;

/**
 * Live readouts (T3.5, Part 6): the challenge asks for the Sun's elevation to be prominent, so it is the
 * largest figure here. Updates at about 10 Hz through the clock store. The state is written as a word
 * as well as styled, so it never depends on colour.
 */
export function Readouts({ clock, site, horizon, ephemerisReady }: ReadoutsProps) {
  const { tMs } = useClock(clock);
  if (!ephemerisReady || !horizon) return <div className="ws-skeleton" style={{ height: 120 }} role="status" aria-label="Loading readouts" />;
  let r: Readout | null;
  try { r = read(tMs, site, horizon); }
  catch (err) { return <p role="alert">Readout failed: {err instanceof Error ? err.message : String(err)}</p>; }
  if (!r) return <p role="status">Sun and Earth data unavailable at the current time.</p>;

  return (
    <div className="ro">
      {ROWS.map(({ body, label }) => {
        const b = r[body];
        return (
          <section key={body} className="ro-row" data-body={body} data-state={b.state} aria-label={label}>
            <h3 className="ws-h">{label}</h3>
            <p className="ro-el" aria-label={`Elevation ${formatSigned(b.elDeg)}`}>
              {formatSigned(b.elDeg)}
              <span className="ro-el__unit">elevation</span>
            </p>
            <dl className="ro-dl">
              <dt>Azimuth</dt>
              <dd>{formatAz(b.azDeg)}</dd>
              <dt>Clearance</dt>
              <dd>{b.clearanceDeg === null ? 'Unknown here' : formatSigned(b.clearanceDeg)}</dd>
              <dt>State</dt>
              <dd className="ro-state">{STATE_LABEL[b.state]}</dd>
            </dl>
          </section>
        );
      })}
      <div className="ws-row">
        <SourceTag source="derived" />
        <SourceTag source="assumption" />
        <Help id="low-sun" />
        <Help id="line-of-sight" />
        <span className="ws-summary">Margin {MARGIN_DEG[tierOf(horizon)]}&deg; is an assumption.</span>
      </div>
    </div>
  );
}
