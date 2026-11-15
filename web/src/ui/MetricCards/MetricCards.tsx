import { useId, useState } from 'react';
import type { MetricsResult } from '../../core/types';
import { MetricCard, MockBadge, SourceTag } from '../components';
import { Help } from '../Learn/Learn';
import { smoothly } from '../smooth';
import { metricGroups, metricsSummary } from './format';
import '../workspace.css';
import './MetricCards.css';

export interface MetricCardsProps {
  /** null when no site is selected */
  metrics: MetricsResult | null;
  /** true while the numbers come from the mock science layer (T3.0) */
  mock: boolean;
}

/**
 * Cards for the Part 6 metrics (T3.5). Each card leads with the cautious value; the ranges stay hidden
 * until asked for, so there is no plus-or-minus on every figure. Every card carries its source tag.
 */
export function MetricCards({ metrics, mock }: MetricCardsProps) {
  const [ranges, setRanges] = useState(false);
  const id = useId();
  if (!metrics) return <p className="ws-empty">Select a site to see its metrics.</p>;

  return (
    <div className="ws-stack">
      <div className="ws-row">
        <SourceTag source="derived" />
        <Help id="states" />
        {mock && <MockBadge />}
        <button
          type="button"
          className="ws-toggle"
          aria-pressed={ranges}
          aria-controls={id}
          onClick={() => smoothly(() => setRanges((v) => !v))}
          style={{ marginLeft: 'auto' }}
        >
          {ranges ? 'Hide ranges' : 'Show ranges'}
        </button>
      </div>
      <p className="ws-summary">{metricsSummary(metrics)}</p>
      <div id={id} className="mc-groups">
        {metricGroups(metrics).map((g) => (
          <section key={g.id} className="mc-group" data-group={g.id} aria-labelledby={`${id}-${g.id}`}>
            <h3 className="ws-h" id={`${id}-${g.id}`}>
              {g.title}
            </h3>
            <div className="mc-grid">
              {g.items.map((it) => (
                <MetricCard key={it.key} label={it.label} value={it.value} range={ranges ? `Range ${it.range}` : undefined} source="derived" />
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
