import './components.css';
import { SourceTag, type Source } from './SourceTag';

export interface MetricCardProps {
  label: string;
  value: string;
  unit?: string;
  /** Range text, shown on demand only (Part07). */
  range?: string;
  source: Source;
}

export function MetricCard({ label, value, unit, range, source }: MetricCardProps) {
  return (
    <article className="cn-metric">
      <p className="cn-metric__label">{label}</p>
      <p className="cn-metric__value">
        {value}
        {unit && <span className="cn-metric__unit">{unit}</span>}
      </p>
      {range && <p className="cn-metric__range">{range}</p>}
      <div className="cn-metric__tag">
        <SourceTag source={source} />
      </div>
    </article>
  );
}
