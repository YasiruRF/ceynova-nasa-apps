import { useEffect, useMemo, useState, type ComponentProps } from 'react';
import { MARGIN_DEG } from '../../core/config';
import type { ClockStore } from '../../core/clock';
import { formatDuration, formatPercent } from '../../core/format';
import type { LanderClass, Site } from '../../core/types';
import { availableSample } from '../../data/ephemerisYears';
import { clearanceSeries, skyAt, skyTrack, tierOf, type ScenarioResult } from '../../data/science';
import { useScience } from '../../data/scienceClient';
import { ClearanceChart } from '../ClearanceChart/ClearanceChart';
import { Companion2D } from '../Companion2D/Companion2D';
import { Chip } from '../components';
import { TIER_LABEL } from '../MoonView/labels';
import { PowerPanel } from '../PowerPanel/PowerPanel';
import { SkyPath } from '../SkyPath/SkyPath';
import '../workspace.css';
import './PinCompare.css';

/** How long the close animation runs before the window is unmounted (matches PinCompare.css). */
export const PIN_COMPARE_ANIM_MS = 360;

const SECTIONS = [
  { id: 'metrics', label: 'Metrics' },
  { id: 'sky', label: 'Sky path' },
  { id: 'clearance', label: 'Clearance' },
  { id: 'view2d', label: '2D view' },
  { id: 'power', label: 'Power' },
] as const;
type SectionId = (typeof SECTIONS)[number]['id'];

type MetricKey = 'sun' | 'dark' | 'earth' | 'out' | 'both';
const METRIC_ROWS: ReadonlyArray<{ key: MetricKey; label: string; kind: 'pct' | 'dur' }> = [
  { key: 'sun', label: 'Sun above terrain horizon', kind: 'pct' },
  { key: 'dark', label: 'Longest time without Sun', kind: 'dur' },
  { key: 'earth', label: 'Line of sight to Earth', kind: 'pct' },
  { key: 'out', label: 'Longest time without Earth', kind: 'dur' },
  { key: 'both', label: 'Both Sun and Earth visible', kind: 'pct' },
];

/** Cautious value of one metric, or null while it is computing or incomplete. */
export function metricValue(r: Pick<ScenarioResult, 'metrics'> | null, key: MetricKey): number | null {
  if (!r) return null;
  const m = r.metrics;
  if (key === 'sun') return m.sun.status === 'complete' ? m.sun.values.visibleFraction.cautious : null;
  if (key === 'dark') return m.sun.status === 'complete' ? m.sun.values.longestOutageMs.cautious : null;
  if (key === 'earth') return m.earth.status === 'complete' ? m.earth.values.visibleFraction.cautious : null;
  if (key === 'out') return m.earth.status === 'complete' ? m.earth.values.longestOutageMs.cautious : null;
  return m.combined.status === 'complete' ? m.combined.values.bothVisibleFraction.cautious : null;
}

/** Index of the best value among the sites (more is better for shares, less for gaps), or -1 when it is a tie or unknown. */
export function bestIndex(values: ReadonlyArray<number | null>, kind: 'pct' | 'dur'): number {
  const known = values.filter((v): v is number => v !== null);
  if (known.length < 2) return -1;
  const best = kind === 'pct' ? Math.max(...known) : Math.min(...known);
  if (known.every((v) => v === best)) return -1;
  return values.indexOf(best);
}

interface Scope {
  clock: ClockStore;
  landerClass: LanderClass;
  startMs: number;
  durationMs: number;
  ephemerisReady: boolean;
}

function MetricsTable({ sites, scope }: { sites: Site[]; scope: Scope }) {
  const science = useScience();
  science.version();
  const results = sites.map((s) => science.scenario({ siteId: s.id, landerClass: scope.landerClass, startMs: scope.startMs, durationMs: scope.durationMs }));
  return (
    <div className="pc-table-wrap">
      <table className="pc-table">
        <caption className="pc-sr">Cautious values for each site</caption>
        <thead>
          <tr>
            <th scope="col">Metric</th>
            {sites.map((s) => <th scope="col" key={s.id}>{s.name}</th>)}
          </tr>
        </thead>
        <tbody>
          {METRIC_ROWS.map((row) => {
            const values = results.map((r) => metricValue(r, row.key));
            const best = bestIndex(values, row.kind);
            return (
              <tr key={row.key}>
                <th scope="row">{row.label}</th>
                {values.map((v, i) => (
                  <td key={sites[i].id} data-best={i === best}>
                    <span className="pc-val">
                      {v === null ? (results[i] ? '—' : 'Computing…') : row.kind === 'pct' ? formatPercent(v) : formatDuration(v)}
                    </span>
                    {row.kind === 'pct' && v !== null && (
                      <span className="pc-bar" aria-hidden="true"><i style={{ width: `${Math.max(0, Math.min(1, v)) * 100}%` }} data-i={i % 4} /></span>
                    )}
                    {i === best && <em className="pc-best">best</em>}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="ws-summary">Cautious values over the same window for every site. Visibility only; not a power figure, a radio link or a landing-safety assessment.</p>
    </div>
  );
}

function SiteColumn({ site, section, scope }: { site: Site; section: Exclude<SectionId, 'metrics'>; scope: Scope }) {
  const science = useScience();
  science.version();
  const { clock, landerClass, startMs, durationMs, ephemerisReady } = scope;
  const horizon = ephemerisReady ? science.horizon(site.id, landerClass) : null;
  const endMs = startMs + durationMs;
  const skyPath = useMemo(() => {
    if (!horizon || section !== 'sky') return null;
    const track = (body: 'sun' | 'earth') => skyTrack(body, horizon, startMs, endMs, 60 * 60_000, availableSample);
    return { horizon, sun: track('sun'), earth: track('earth') };
  }, [horizon, startMs, endMs, section]);
  const clearance = useMemo<ComponentProps<typeof ClearanceChart>['data']>(() => {
    if (!horizon || section !== 'clearance') return null;
    const series = (body: 'sun' | 'earth') => clearanceSeries(body, horizon, startMs, endMs, 30 * 60_000, availableSample);
    return { startMs, endMs, marginDeg: MARGIN_DEG[tierOf(horizon)], sun: series('sun'), earth: series('earth') };
  }, [horizon, startMs, endMs, section]);
  const sunSkyAt = useMemo(() => (horizon && section === 'power' ? skyAt('sun', horizon, availableSample) : null), [horizon, section]);
  const result = section === 'power' ? science.scenario({ siteId: site.id, landerClass, startMs, durationMs }) : null;

  switch (section) {
    case 'sky': return <SkyPath clock={clock} data={skyPath} />;
    case 'clearance': return <ClearanceChart clock={clock} data={clearance} mock={false} />;
    case 'view2d': return <Companion2D clock={clock} sites={[site]} selected={site} ephemerisReady={ephemerisReady} />;
    case 'power': return <PowerPanel result={result} sunSkyAt={sunSkyAt} />;
  }
}

export interface PinCompareProps extends Scope {
  /** The pins being compared, in the order they were picked. */
  sites: Site[];
  open: boolean;
  onClose: () => void;
  onRemove: (id: string) => void;
}

/**
 * Pin comparison window. It slides in over the other windows (which the page CSS pushes away while
 * `data-pin-compare` is set on the document) and shows the picked pins side by side: metrics with bars,
 * sky path, clearance, 2D view and the illustrative solar input. It keeps the closing animation by staying
 * mounted for PIN_COMPARE_ANIM_MS after `open` turns false.
 */
export function PinCompare({ sites, open, onClose, onRemove, ...scope }: PinCompareProps) {
  const [section, setSection] = useState<SectionId>('metrics');
  const [mounted, setMounted] = useState(open);
  useEffect(() => {
    if (open) { setMounted(true); return; }
    const t = window.setTimeout(() => setMounted(false), PIN_COMPARE_ANIM_MS);
    return () => window.clearTimeout(t);
  }, [open]);
  useEffect(() => {
    document.documentElement.dataset.pinCompare = open ? 'true' : 'false';
    return () => { delete document.documentElement.dataset.pinCompare; };
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!mounted) return null;
  return (
    <aside className="pc-win" data-open={open} role="dialog" aria-label="Compare pins" aria-hidden={!open}>
      <header className="pc-head">
        <h2 className="pc-title">Compare pins <span className="pc-count">{sites.length}</span></h2>
        <div className="pc-tabs" role="tablist" aria-label="What to compare">
          {SECTIONS.map((s) => (
            <button key={s.id} type="button" role="tab" aria-selected={section === s.id} className="pc-tab" onClick={() => setSection(s.id)}>
              {s.label}
            </button>
          ))}
        </div>
        <button type="button" className="pc-close" aria-label="Close comparison" onClick={onClose}>×</button>
      </header>
      <div className="pc-body">
        {section === 'metrics' ? (
          <MetricsTable sites={sites} scope={scope} />
        ) : (
          <div className="pc-cols">
            {sites.map((s, i) => (
              <section key={s.id} className="pc-col" aria-label={s.name}>
                <div className="pc-col__head">
                  <span className="pc-swatch" data-i={i % 4} aria-hidden="true" />
                  <strong className="pc-col__name">{s.name}</strong>
                  <Chip>{TIER_LABEL[s.tier]}</Chip>
                  <button type="button" className="pc-col__x" aria-label={`Remove ${s.name} from the comparison`} onClick={() => onRemove(s.id)}>×</button>
                </div>
                <SiteColumn site={s} section={section} scope={scope} />
              </section>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
