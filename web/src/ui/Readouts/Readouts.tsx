import type { ClockStore } from '../../core/clock';
import { sampleAt } from '../../core/ephemeris';
import { MARGIN_DEG } from '../../core/config';
import { createGeometricHorizon, resolveObserverAltitudeM } from '../../core/observer';
import type { HorizonProfile, Site } from '../../core/types';
import { SourceTag } from '../components';
import { Help } from '../Learn/Learn';
import { STATE_LABEL } from '../MetricCards/format';
import { useClock } from '../useClock';
import { computeReadout, formatAz, formatSigned, type Readout } from './readoutData';
import '../workspace.css';
import './Readouts.css';

export interface ReadoutsProps {
  clock: ClockStore;
  site: Site;
  /** The horizon in use, or null for a geometric (flat) result. */
  horizon: HorizonProfile | null;
  ephemerisReady: boolean;
}

function read(clockMs: number, site: Site, horizon: HorizonProfile | null): Readout | null {
  try {
    const matching =
      horizon && horizon.siteId === site.id && horizon.latDeg === site.latDeg && horizon.lonDegEast === site.lonDegEast ? horizon : null;
    const h = matching ?? createGeometricHorizon(site, 'medium', 2);
    const altitudeM = resolveObserverAltitudeM(site, h, h.observerHeightM);
    return computeReadout(sampleAt(clockMs), site, altitudeM, h, MARGIN_DEG[site.tier]);
  } catch {
    return null; // ephemeris year not loaded yet, or the clock is outside it
  }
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
  const r = ephemerisReady ? read(tMs, site, horizon) : null;
  if (!r) return <div className="ws-skeleton" style={{ height: 120 }} role="status" aria-label="Loading readouts" />;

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
        <span className="ws-summary">Margin {MARGIN_DEG[site.tier]}&deg; is an assumption.</span>
      </div>
    </div>
  );
}
