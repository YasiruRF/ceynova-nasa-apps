import { useId, useMemo, useState } from 'react';
import { formatDuration } from '../../core/format';
import {
  BATTERY_LINE_CAVEAT, DEFAULT_AREA_M2, DEFAULT_EFFICIENCY, POWER_BANNER, POWER_IGNORED, POWER_OUTPUT_LABEL,
  SOLAR_CONSTANT_SOURCE, SOLAR_CONSTANT_W_M2, batteryEnergyWh, energyWh, type Orientation,
} from '../../core/power';
import type { Sky } from '../../core/types';
import type { ScenarioResult } from '../../data/science';
import { SourceTag } from '../components';
import '../workspace.css';

const PRESETS: ReadonlyArray<{ id: Orientation['kind']; label: string }> = [
  { id: 'horizontal', label: 'Horizontal panel' },
  { id: 'vertical_fixed', label: 'Vertical, fixed azimuth' },
  { id: 'vertical_tracking', label: 'Vertical, azimuth-tracking' },
  { id: 'two_axis', label: 'Ideal two-axis tracking (upper bound)' },
];

const wh = (v: number) => `${v >= 100 ? Math.round(v).toLocaleString('en-US') : v.toFixed(1)} Wh`;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

export interface PowerPanelProps {
  /** Intervals and metrics of the selected site over the clock window, or null. */
  result: ScenarioResult | null;
  /** Sun sky position at a time for that site; null where no ephemeris is loaded. */
  sunSkyAt: ((tMs: number) => Sky | null) | null;
}

/**
 * Illustrative solar input (T5.4, Part 10). Optional, closed by default, Planner mode only. The
 * banner and the list of ignored effects are always visible. Energy is a range from the same Sun
 * intervals as everything else: clear only (cautious) to clear plus marginal (optimistic).
 * These numbers never appear in the compare chips or in game scoring.
 */
export function PowerPanel({ result, sunSkyAt }: PowerPanelProps) {
  const uid = useId();
  const [kind, setKind] = useState<Orientation['kind']>('horizontal');
  const [facing, setFacing] = useState(0);
  const [efficiencyPct, setEfficiencyPct] = useState(DEFAULT_EFFICIENCY * 100);
  const [area, setArea] = useState(DEFAULT_AREA_M2);
  const [loadW, setLoadW] = useState(50);

  const energy = useMemo(() => {
    if (!result || !sunSkyAt) return null;
    const orientation: Orientation = kind === 'vertical_fixed' ? { kind, facingAzDeg: facing } : { kind };
    // A time with no ephemeris contributes nothing rather than a guess.
    const at = (t: number) => sunSkyAt(t) ?? { elDeg: 0, azDeg: 0, distKm: Infinity };
    try {
      return energyWh({ areaM2: area, efficiency: efficiencyPct / 100, orientation }, result.sun, at);
    } catch {
      return null;
    }
  }, [result, sunSkyAt, kind, facing, efficiencyPct, area]);

  return (
    <div className="ws-stack">
      <p className="ws-note" data-tone="warn" role="note"><strong>{POWER_BANNER}.</strong></p>
      <p className="ws-summary">Ignored: {POWER_IGNORED.join('; ').toLowerCase()}.</p>

      <div className="ws-field">
        <label className="ws-label" htmlFor={`${uid}-o`}>Panel orientation (illustrative geometry)</label>
        <select id={`${uid}-o`} className="ws-input" value={kind} onChange={(e) => setKind(e.target.value as Orientation['kind'])}>
          {PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
        </select>
      </div>
      {kind === 'vertical_fixed' && (
        <div className="ws-field">
          <label className="ws-label" htmlFor={`${uid}-f`}>Panel faces azimuth (degrees clockwise from north)</label>
          <input id={`${uid}-f`} className="ws-input" type="number" min={0} max={360} step={5} value={facing} onChange={(e) => setFacing(clamp(Number(e.target.value), 0, 360))} />
        </div>
      )}
      <div className="ws-row">
        <div className="ws-field">
          <label className="ws-label" htmlFor={`${uid}-e`}>Efficiency, percent</label>
          <input id={`${uid}-e`} className="ws-input" type="number" min={1} max={100} step={1} value={efficiencyPct} onChange={(e) => setEfficiencyPct(clamp(Number(e.target.value), 1, 100))} />
        </div>
        <div className="ws-field">
          <label className="ws-label" htmlFor={`${uid}-a`}>Panel area, m²</label>
          <input id={`${uid}-a`} className="ws-input" type="number" min={0.1} max={100} step={0.1} value={area} onChange={(e) => setArea(clamp(Number(e.target.value), 0.1, 100))} />
        </div>
      </div>
      <div className="ws-row"><SourceTag source="assumption" /><span className="ws-summary">Efficiency, area and orientation are assumptions.</span></div>

      {!result || !energy ? (
        <p className="ws-empty">{result ? 'Sun positions are not loaded for this window.' : 'Select a site to see its illustrative solar input.'}</p>
      ) : (
        <section aria-label={POWER_OUTPUT_LABEL}>
          <h3 className="ws-h">{POWER_OUTPUT_LABEL}</h3>
          <p className="ws-p">
            <strong>{wh(energy.cautiousWhPerM2)}</strong> cautious (Sun above terrain horizon, clear only), up to {wh(energy.optimisticWhPerM2)} counting marginal time.
          </p>
          {area !== 1 && <p className="ws-p">For {area} m²: {wh(energy.cautiousWh)} cautious, up to {wh(energy.optimisticWh)}.</p>}
          <div className="ws-row"><SourceTag source="derived" /><SourceTag source="nasa" /></div>
          <p className="ws-summary">
            Window of {formatDuration(result.metrics.windowMs)}. Irradiance is {SOLAR_CONSTANT_W_M2} W/m² at 1 AU ({SOLAR_CONSTANT_SOURCE}), scaled by the Sun distance from the ephemeris.
          </p>
          <details className="ws-note">
            <summary className="ws-h" style={{ cursor: 'pointer' }}>Battery line</summary>
            <div className="ws-field">
              <label className="ws-label" htmlFor={`${uid}-l`}>Load, watts (assumption)</label>
              <input id={`${uid}-l`} className="ws-input" type="number" min={0} max={100000} step={10} value={loadW} onChange={(e) => setLoadW(clamp(Number(e.target.value), 0, 100000))} />
            </div>
            {result.metrics.sun.status === 'complete' ? (
              <p className="ws-p">
                Energy to cover the longest darkness ({formatDuration(result.metrics.sun.values.longestOutageMs.cautious)}, cautious):{' '}
                <strong>{wh(batteryEnergyWh(loadW, result.metrics.sun.values.longestOutageMs.cautious))}</strong>; optimistic {wh(batteryEnergyWh(loadW, result.metrics.sun.values.longestOutageMs.optimistic))}.
              </p>
            ) : (
              <p className="ws-p">Longest darkness unavailable (incomplete Sun coverage).</p>
            )}
            <p className="ws-summary">{BATTERY_LINE_CAVEAT}.</p>
          </details>
        </section>
      )}
    </div>
  );
}
