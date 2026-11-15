import type { HorizonProfile, Site } from '../../core/types';
import { MARGIN_DEG } from '../../core/config';
import { MockBadge, SourceTag } from '../components';
import { DataTable } from '../DataTable';
import {
  ASSUMPTIONS,
  DEMS,
  KERNELS,
  LIMITS,
  TIER_MEANING,
  TIER_NAME,
  VALIDATION_FROM,
  VALIDATION_ROWS,
  VALIDATION_SUMMARY,
  marginRows,
} from './methodContent';
import '../workspace.css';
import './MethodPanel.css';

export interface MethodPanelProps {
  /** The site the panel describes, or null before one is chosen. */
  site: Site | null;
  /** The horizon actually in use, or null when the result is geometric. */
  horizon: HorizonProfile | null;
  /** True while charts and metrics come from the mock science layer. */
  mock: boolean;
}

const deg = (v: number) => `${v.toFixed(v === 0 ? 0 : 6)}`;

/** Method and sources panel (T3.10, Part 7 item 9): provenance, margins, assumptions and limits. */
export function MethodPanel({ site, horizon, mock }: MethodPanelProps) {
  return (
    <div className="ws-stack mp">
      {mock && (
        <p className="ws-note" data-tone="warn" role="note">
          <MockBadge /> The timeline and clearance numbers are placeholders until the visibility and metrics modules
          are connected. Everything else on this page is copied from project reports.
        </p>
      )}

      <section className="mp-sec" aria-labelledby="mp-site">
        <h3 className="ws-h" id="mp-site">
          This site
        </h3>
        {site ? (
          <dl className="mp-dl">
            <dt>Site</dt>
            <dd>{site.name}</dd>
            <dt>Fidelity tier</dt>
            <dd>{TIER_NAME[site.tier]}</dd>
            <dt>DEM resolution</dt>
            <dd>{site.tier === 'geometric' ? 'None (flat horizon)' : `${horizon?.resolutionM ?? (site.tier === 'terrain_20m' ? 20 : site.tier === 'terrain_60m' ? 60 : 80)} m`}</dd>
            <dt>Margin</dt>
            <dd>
              {MARGIN_DEG[site.tier]}° <SourceTag source="assumption" />
            </dd>
            <dt>Observer height</dt>
            <dd>
              {site.tier === 'geometric' ? '2 m above a zero-elevation baseline' : `${horizon?.observerHeightM ?? 2} m above local ground`}{' '}
              <SourceTag source="assumption" />
            </dd>
          </dl>
        ) : (
          <p className="ws-empty">Select a site to see which tier and DEM its numbers use.</p>
        )}
        {site && <p className="ws-p">{TIER_MEANING[site.tier]}</p>}
      </section>

      <section className="mp-sec" aria-labelledby="mp-margins">
        <h3 className="ws-h" id="mp-margins">
          Margins by tier <SourceTag source="assumption" />
        </h3>
        <p className="ws-p">
          Above the margin is clear, below minus the margin is blocked, and between is marginal.
        </p>
        <DataTable
          caption="Margin half-width per fidelity tier"
          columns={['Tier', 'Margin']}
          rows={marginRows().map((r) => [r.name, `${r.marginDeg}°`])}
        />
      </section>

      <section className="mp-sec" aria-labelledby="mp-data">
        <h3 className="ws-h" id="mp-data">
          Data and kernels <SourceTag source="nasa" />
        </h3>
        <DataTable
          caption="LOLA terrain products used"
          label="Show terrain products"
          columns={['Product', 'Resolution', 'Used for']}
          rows={DEMS.map((d) => [d.product, `${d.resolutionM} m`, d.note])}
        />
        <DataTable
          caption="SPICE kernels (NAIF)"
          label="Show SPICE kernels"
          columns={['File', 'Purpose']}
          rows={KERNELS.map((k) => [k.file, k.purpose])}
        />
      </section>

      <section className="mp-sec" aria-labelledby="mp-assume">
        <h3 className="ws-h" id="mp-assume">
          Assumptions
        </h3>
        <ul className="mp-list">
          {ASSUMPTIONS.map((a) => (
            <li key={a.text}>
              <SourceTag source={a.source} />
              <span>{a.text}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="mp-sec" aria-labelledby="mp-limits">
        <h3 className="ws-h" id="mp-limits">
          Limits
        </h3>
        <ul className="mp-list">
          {LIMITS.map((l) => (
            <li key={l.text}>
              <SourceTag source={l.source} />
              <span>{l.text}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="mp-sec" aria-labelledby="mp-valid">
        <h3 className="ws-h" id="mp-valid">
          Check against JPL Horizons <SourceTag source="derived" />
        </h3>
        <p className="ws-summary">{VALIDATION_SUMMARY}</p>
        <DataTable
          caption={`SPICE minus Horizons, degrees, Shackleton rim point. Source: ${VALIDATION_FROM}`}
          columns={['UTC', 'Body', 'Quantity', 'SPICE', 'Horizons', 'Difference']}
          rows={VALIDATION_ROWS.map((r) => [r.utc, r.body, r.quantity, deg(r.spice), deg(r.horizons), deg(r.diff)])}
        />
      </section>

      <section className="mp-sec" aria-labelledby="mp-charts">
        <h3 className="ws-h" id="mp-charts">
          Charts and their tables
        </h3>
        <p className="ws-p">
          Every chart has a one-line summary for screen readers and a Show as table button. The timeline and the
          clearance chart each carry theirs, and the tables above work the same way.
        </p>
      </section>
    </div>
  );
}
