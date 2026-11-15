import { useState, type ReactNode } from 'react';
import type { HorizonProfile, LanderClass, MetricsResult, Site } from '../../core/types';
import type { ScenarioResult } from '../../data/science';
import { MetricCards } from '../MetricCards/MetricCards';
import { classify, type Outcome, type PlannerState } from '../../core/planner';
import { metricGroups } from '../MetricCards/format';
import { TIER_LABEL } from '../MoonView/labels';
import { FlightPath } from '../MissionPlanner/FlightPath';
import { setHighlight } from '../Timeline/highlight';
import { smoothly } from '../smooth';
import '../workspace.css';
import './EvaluateFlow.css';

export type Detail = 'simple' | 'science';
type Step = 'site' | 'date' | 'results';
const STEPS: Array<[Step, string]> = [
  ['site', 'Where'],
  ['date', 'When'],
  ['results', 'Answer'],
];

export interface EvaluateFlowProps {
  /** Step content: the existing site picker and date panel are passed in, not rebuilt. */
  sitePanel: ReactNode;
  datePanel: ReactNode;
  site: Site | null;
  horizon: HorizonProfile | null;
  metrics: MetricsResult | null;
  result: ScenarioResult | null;
  detail: Detail;
  onDetail: (d: Detail) => void;
  onCompare: () => void;
  /** Moves the clock, so "Show me why" can take the user to the start of the interval behind a number. */
  onJump?: (tMs: number) => void;
  landerClass?: LanderClass;
  onLanderClass?: (c: LanderClass) => void;
  /** The user's mission limits. When given, the answer says whether the site meets them. */
  limits?: Pick<PlannerState, 'minSunPct' | 'maxDarknessHrs' | 'minEarthPct' | 'comms'>;
  /** Optional flight-path timing so the schematic rocket transfer renders here too. */
  flight?: { touchdownMs: number; transitDays: number; surfaceDays: number };
  /** Guided journey: show only the answer (the journey owns the step bar and the Simple/Science switch) and send side trips out. */
  bare?: boolean;
  onTrip?: (trip: Trip) => void;
}

export type Trip = 'compare' | 'dates' | 'meaning' | 'calc' | 'brief';

const VERDICT: Record<Outcome, string> = {
  Confirmed: 'Meets your limits',
  Possible: 'May meet your limits',
  Fail: 'Does not meet your limits',
};

/** Verdict from the planner's own classify(); the margin is the cautious value against each limit. */
function Verdict({ metrics, limits }: { metrics: MetricsResult; limits: NonNullable<EvaluateFlowProps['limits']> }) {
  const r = classify(limits, metrics);
  if (!r) return null;
  return (
    <div className="ef-verdict" data-outcome={r.outcome} role="status">
      <strong>{VERDICT[r.outcome]}</strong>
      <ul>
        {r.checks.map((c) => {
          const margin = c.comparison === 'min' ? c.value.cautious - c.limit : c.limit - c.value.cautious;
          return (
            <li key={c.key}>
              {c.label}: {c.value.cautious.toFixed(c.unit === '%' ? 0 : 1)} {c.unit} against {c.comparison === 'min' ? 'at least' : 'at most'} {c.limit} {c.unit}{' '}
              ({margin >= 0 ? `within by ${margin.toFixed(c.unit === '%' ? 0 : 1)} ${c.unit}` : `short by ${(-margin).toFixed(c.unit === '%' ? 0 : 1)} ${c.unit}`})
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** The four numbers that answer the question: two for the Sun, two for Earth. Cautious values only. */
/** The four combinations of Sun and Earth in plain words, as shares of the window (marginal moments are left out). */
function PlainWords({ metrics }: { metrics: MetricsResult }) {
  if (metrics.combined.status !== 'complete') return null;
  const p = metrics.combined.knownStatePairsMs;
  const w = metrics.windowMs;
  if (!w) return null;
  const pct = (ms: number) => `${Math.round((ms / w) * 100)}%`;
  return (
    <ul className="ef-words" aria-label="Sun and Earth together">
      <li>Sun and Earth both up: {pct(p.clear.clear)}</li>
      <li>Sun up, Earth hidden: {pct(p.clear.blocked)}</li>
      <li>Earth up, Sun hidden: {pct(p.blocked.clear)}</li>
      <li>Both hidden: {pct(p.blocked.blocked)}</li>
    </ul>
  );
}

const utc = (ms: number) => new Date(ms).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';

/** The longest stretch in which the body is below the terrain horizon, taken from the computed intervals. */
function longestHidden(result: ScenarioResult | null, body: 'sun' | 'earth') {
  let best: { startMs: number; endMs: number } | null = null;
  for (const iv of result?.[body] ?? []) {
    if (iv.state === 'blocked' && (!best || iv.endMs - iv.startMs > best.endMs - best.startMs)) best = iv;
  }
  return best;
}

function AnswerGrid({ metrics, result, onJump }: { metrics: MetricsResult; result: ScenarioResult | null; onJump?: (tMs: number) => void }) {
  const [why, setWhy] = useState<string | null>(null);
  const g = metricGroups(metrics);
  const pick = (grp: 'sun' | 'earth', key: string) => g.find((x) => x.id === grp)?.items.find((i) => i.key === key)?.value ?? '—';
  const cells: Array<[string, string, string, 'sun' | 'earth']> = [
    ['Sun above terrain horizon', pick('sun', 'sun-fraction'), 'share of your window', 'sun'],
    ['Longest time without Sun', pick('sun', 'sun-dark'), '', 'sun'],
    ['Line of sight to Earth', pick('earth', 'earth-fraction'), 'share of your window', 'earth'],
    ['Longest time without Earth', pick('earth', 'earth-out'), '', 'earth'],
  ];
  const show = (tone: 'sun' | 'earth') => {
    const iv = longestHidden(result, tone);
    if (!iv) return;
    onJump?.(iv.startMs);
    setHighlight({ startMs: iv.startMs, endMs: iv.endMs });
    setWhy(`${tone === 'sun' ? 'The Sun' : 'Earth'} is below the terrain horizon from ${utc(iv.startMs)} to ${utc(iv.endMs)}. The clock is at the start of that period.`);
  };
  return (
    <div className="ef-grid">
      {cells.map(([label, value, sub, tone]) => (
        <div key={label} className="ef-cell" data-tone={tone}>
          <span className="ef-cell__l">{label}</span>
          <strong className="ef-cell__v">{value}</strong>
          {sub && <small>{sub}</small>}
          {label.startsWith('Longest') && longestHidden(result, tone) && (
            <button type="button" className="ef-why" onClick={() => show(tone)}>Show me why</button>
          )}
        </div>
      ))}
      {why && (
        <p className="ef-note" role="status" style={{ gridColumn: '1 / -1' }}>
          {why}{' '}
          <button type="button" className="ef-why" onClick={() => { setWhy(null); setHighlight(null); }}>Back to answer</button>
        </p>
      )}
    </div>
  );
}

/** Plain-language state of the terrain model, taken from what was actually computed. */
function TerrainNote({ result }: { result: ScenarioResult | null }) {
  if (!result) return null;
  if (result.tier === 'geometric') {
    return (
      <p className="ef-note" role="note">
        <strong>Flat-horizon model.</strong> This site has no validated terrain horizon, so Sun and Earth visibility here ignores hills and crater rims
        and can be optimistic.
      </p>
    );
  }
  return <p className="ef-note" role="note">Terrain-aware horizon: {TIER_LABEL[result.tier]}.</p>;
}

export function buildProsAndCons(metrics: MetricsResult, result: ScenarioResult | null): { pros: string[]; cons: string[] } {
  const pros: string[] = [];
  const cons: string[] = [];

  if (metrics.sun.status === 'complete') {
    const sun = metrics.sun.values.visibleFraction.cautious * 100;
    const optSun = metrics.sun.values.visibleFraction.optimistic * 100;
    const darkH = metrics.sun.values.longestOutageMs.cautious / 3_600_000;

    if (sun >= 75) {
      pros.push(`Strong solar illumination: Sun is above the terrain horizon ${Math.round(sun)}% of the window (up to ${Math.round(optSun)}% optimistic).`);
    } else if (sun >= 50) {
      pros.push(`Moderate solar illumination (${Math.round(sun)}% cautious), suitable if battery margins cover night intervals.`);
    } else {
      cons.push(`Limited sunlight: Sun is visible only ${Math.round(sun)}% of the window (cautious), requiring heavy energy storage or hibernation.`);
    }

    if (darkH <= 24) {
      pros.push(`Short continuous darkness: longest shadow stretch is ${darkH.toFixed(1)} h, easing thermal and battery sizing.`);
    } else if (darkH <= 72) {
      cons.push(`Multi-day darkness: longest continuous shadow is ${darkH.toFixed(1)} h — plan thermal survival and battery reserves.`);
    } else {
      cons.push(`Extended lunar night: ${darkH.toFixed(1)} h of continuous darkness creates high thermal and power risk.`);
    }
  } else {
    cons.push('Solar visibility has incomplete data coverage in this window.');
  }

  if (metrics.earth.status === 'complete') {
    const earth = metrics.earth.values.visibleFraction.cautious * 100;
    const earthGapH = metrics.earth.values.longestOutageMs.cautious / 3_600_000;

    if (earth >= 85) {
      pros.push(`Reliable Direct-to-Earth link: Earth is in line of sight ${Math.round(earth)}% of the window${earthGapH > 0 ? ` (max blackout ${earthGapH.toFixed(1)} h)` : ' with no blackouts'}.`);
    } else if (earth >= 40) {
      cons.push(`Intermittent Earth visibility (${Math.round(earth)}%): longest Earth blackout is ${earthGapH.toFixed(1)} h, requiring store-and-forward ops or relay support.`);
    } else {
      cons.push(`Low or no Direct-to-Earth contact (${Math.round(earth)}%): a lunar communications relay is strongly recommended.`);
    }
  } else {
    cons.push('Earth visibility has incomplete data coverage in this window.');
  }

  if (metrics.combined.status === 'complete') {
    const both = metrics.combined.values.bothVisibleFraction.cautious * 100;
    if (both >= 50) {
      pros.push(`Good live-operations overlap: Sun and Earth are visible together ${Math.round(both)}% of the time.`);
    } else {
      cons.push(`Low simultaneous Sun + Earth window (${Math.round(both)}%): daytime operations may frequently run out of direct Earth contact.`);
    }
  }

  if (result && result.tier !== 'geometric') {
    pros.push(`Terrain model: backed by ${TIER_LABEL[result.tier]} horizon elevation profiles.`);
  } else if (result?.tier === 'geometric') {
    cons.push('Terrain model: uses a flat 0° geometric horizon (no local crater/ridge masking data), so real shadows may be longer.');
  }

  return { pros, cons };
}

function ProsAndCons({ metrics, result }: { metrics: MetricsResult; result: ScenarioResult | null }) {
  const { pros, cons } = buildProsAndCons(metrics, result);
  return (
    <div className="ef-proscons">
      <div className="ef-pc-col">
        <h4 className="ws-h">Pros</h4>
        {pros.length > 0 ? (
          <ul className="ef-pc-list ef-pc-list--pro">
            {pros.map((p) => <li key={p}>{p}</li>)}
          </ul>
        ) : (
          <p className="ws-summary">No strong advantages stand out for this window.</p>
        )}
      </div>
      <div className="ef-pc-col">
        <h4 className="ws-h">Cons &amp; watch-outs</h4>
        {cons.length > 0 ? (
          <ul className="ef-pc-list ef-pc-list--con">
            {cons.map((c) => <li key={c}>{c}</li>)}
          </ul>
        ) : (
          <p className="ws-summary">No major geometric watch-outs for this window.</p>
        )}
      </div>
    </div>
  );
}

/**
 * Guided evaluation (Part 1 of the redesign): choose a site, choose a date, read the result, all in one
 * panel. Simple shows a plain sentence; Science adds the metric cards, the method and its limits. The
 * scenario is the app's own state, so switching detail or leaving the panel never loses it.
 */
export function EvaluateFlow({ sitePanel, datePanel, site, metrics, result, onCompare, limits, flight, onJump, landerClass, onLanderClass, bare, onTrip }: EvaluateFlowProps) {
  const [step, setStep] = useState<Step>(bare || site ? 'results' : 'site');
  const go = (s: Step) => smoothly(() => setStep(s));
  const idx = STEPS.findIndex(([id]) => id === step);

  return (
    <div className="ws-stack ef">
      {!bare && <ol className="ef-steps" aria-label="Evaluation steps">
        {STEPS.map(([id, label], i) => (
          <li key={id}>
            <button
              type="button"
              className="ef-step"
              aria-current={id === step ? 'step' : undefined}
              data-done={i < idx}
              disabled={id === 'results' && !site}
              onClick={() => go(id)}
            >
              <span className="ef-step__n">{i + 1}</span>
              {label}
            </button>
          </li>
        ))}
      </ol>}

      {step === 'site' && (
        <>
          {site?.id === 'shackleton_rim' && (
            <p className="ef-note">Why this one? A first example: a south-pole rim with 20 m terrain, where the Sun and Earth are not visible at the same times.</p>
          )}
          {sitePanel}
          <button type="button" className="ef-next" disabled={!site} onClick={() => go('date')}>
            {site ? 'Next: choose a date' : 'Select a site to continue'}
          </button>
        </>
      )}

      {step === 'date' && (
        <>
          {datePanel}
          {onLanderClass && (
            <label className="ef-lander">
              Lander size
              <select
                className="ws-input"
                value={landerClass}
                onChange={(e) => {
                  const c = e.target.value as LanderClass;
                  smoothly(() => onLanderClass(c));
                }}
              >
                <option value="small">Small</option>
                <option value="medium">Medium</option>
                <option value="large">Large</option>
              </select>
            </label>
          )}
          <button type="button" className="ef-next" onClick={() => go('results')}>
            See the answer
          </button>
        </>
      )}

      {step === 'results' && (
        <>
          {!site && <p className="ws-empty">Select a site first.</p>}
          {site && !metrics && <p className="ws-summary" role="status">Computing intervals for {site.name}…</p>}
          {site && metrics && (
            <>
              <div className="ws-row">
                <h3 className="ws-h">{site.name}</h3>
                {result && <span className="ef-badge">{TIER_LABEL[result.tier]}</span>}
              </div>
              {(!bare || result?.tier === 'geometric') && <TerrainNote result={result} />}
              {limits && <Verdict metrics={metrics} limits={limits} />}
              <AnswerGrid metrics={metrics} result={result} onJump={onJump} />
              <PlainWords metrics={metrics} />
              <ProsAndCons metrics={metrics} result={result} />
              <p className="ef-caveat">These are geometric visibility results, not a power figure, a radio link or a landing-safety assessment.</p>
              <MetricCards metrics={metrics} mock={false} />
              {flight && <FlightPath touchdownMs={flight.touchdownMs} transitDays={flight.transitDays} surfaceDays={flight.surfaceDays} zone="utc" />}
              <p className="ef-note">Cautious values</p>
              {onTrip ? (
                <div className="ef-actions">
                  <button type="button" className="ef-next" onClick={() => onTrip('compare')}>Compare</button>
                  <button type="button" className="ws-toggle" onClick={() => onTrip('dates')}>Try other dates</button>
                  <button type="button" className="ws-toggle" onClick={() => onTrip('meaning')}>What does this mean?</button>
                  <button type="button" className="ws-toggle" onClick={() => onTrip('calc')}>How was this calculated?</button>
                  <button type="button" className="ws-toggle" onClick={() => onTrip('brief')}>Mission brief</button>
                </div>
              ) : (
                <div className="ef-actions">
                  <button type="button" className="ef-next" onClick={onCompare}>
                    Compare with another site or date
                  </button>
                  <button type="button" className="ws-toggle" onClick={() => go('date')}>
                    Change date
                  </button>
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
