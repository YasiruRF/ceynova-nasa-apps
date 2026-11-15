import './AdvisorForm.css';
import type { Region } from '../../core/missionAdvisor';
import type { Interval } from '../../core/types';

/** Where your stay sits inside one 29.5-day Moon cycle. */
export function StayBar({ stayDays }: { stayDays: number }) {
  const pct = Math.min(100, (stayDays / 29.5) * 100);
  return (
    <figure className="gx-stay" aria-label={`Your ${stayDays}-day stay against a 29.5-day day and night cycle`}>
      <div className="gx-stay__track" aria-hidden="true">
        <span className="gx-stay__fill" style={{ width: `${pct}%` }} />
      </div>
      <figcaption>
        Your stay: <strong>{stayDays} days</strong> of a 29.5-day cycle. Away from the poles, about half of every cycle is dark.
      </figcaption>
    </figure>
  );
}

const REGION_NOTE: Record<Region, string> = {
  any: 'Every site we have is compared.',
  'south-pole': 'The bottom of the Moon, where some crater floors never see the Sun.',
  'near-side': 'The face we see from Earth.',
  'far-side': 'The side that never faces Earth. No direct line of sight to Earth.',
};

/** A small Moon disc with the chosen region marked. Text says the same thing, so colour is not needed. */
export function RegionSketch({ region }: { region: Region }) {
  return (
    <figure className="gx-region" aria-label={`Region: ${REGION_NOTE[region]}`}>
      <svg viewBox="0 0 120 120" width="110" height="110" aria-hidden="true">
        <defs>
          <clipPath id="gx-disc">
            <circle cx="60" cy="60" r="52" />
          </clipPath>
        </defs>
        <circle cx="60" cy="60" r="52" className="gx-disc" data-dashed={region === 'far-side'} />
        {(region === 'near-side' || region === 'any') && <circle cx="60" cy="60" r="52" className="gx-disc-fill" />}
        {region === 'south-pole' && <rect x="0" y="96" width="120" height="30" clipPath="url(#gx-disc)" className="gx-disc-fill" />}
      </svg>
      <figcaption>{REGION_NOTE[region]}</figcaption>
    </figure>
  );
}

/** Ring showing one share, with the percentage written in the middle. */
export function Donut({ value, label, tone }: { value: number; label: string; tone: 'sun' | 'earth' | 'both' }) {
  const r = 26;
  const c = 2 * Math.PI * r;
  const pct = Math.round(value * 100);
  return (
    <figure className="gx-donut" data-tone={tone} aria-label={`${label}: ${pct}% of the stay`}>
      <svg viewBox="0 0 64 64" width="76" height="76" aria-hidden="true">
        <circle cx="32" cy="32" r={r} className="gx-donut__track" />
        <circle cx="32" cy="32" r={r} className="gx-donut__arc" strokeDasharray={`${c * value} ${c}`} transform="rotate(-90 32 32)" />
        <text x="32" y="36" textAnchor="middle" className="gx-donut__n">{pct}%</text>
      </svg>
      <figcaption>{label}</figcaption>
    </figure>
  );
}

function Bar({ label, intervals, startMs, endMs, tone, summary }: { label: string; intervals: Interval[]; startMs: number; endMs: number; tone: 'sun' | 'earth' | 'both'; summary: string }) {
  const span = endMs - startMs;
  const seg = (iv: Interval) => {
    const s = Math.max(startMs, iv.startMs), e = Math.min(endMs, iv.endMs);
    return e > s ? { left: `${((s - startMs) / span) * 100}%`, width: `${((e - s) / span) * 100}%` } : null;
  };
  return (
    <div className="gx-bar" data-tone={tone}>
      <span className="gx-bar__label">{label}</span>
      <div className="gx-bar__track" role="img" aria-label={summary}>
        {intervals.map((iv, i) => {
          const g = iv.state === 'blocked' ? null : seg(iv);
          return g ? <span key={i} className="gx-bar__seg" data-state={iv.state} style={g} /> : null;
        })}
      </div>
    </div>
  );
}

/** Three timelines across the stay: filled = available, empty = not. Day labels underneath. */
export function DayBars({ sun, earth, both, startMs, endMs }: { sun: Interval[]; earth: Interval[]; both: Interval[]; startMs: number; endMs: number }) {
  const days = Math.round((endMs - startMs) / 86_400_000 * 10) / 10;
  return (
    <div className="gx-bars">
      <Bar label="Sunlight" tone="sun" intervals={sun} startMs={startMs} endMs={endMs} summary="Sunlight over the stay: filled where the Sun is up" />
      <Bar label="Earth in view" tone="earth" intervals={earth} startMs={startMs} endMs={endMs} summary="Earth in direct line of sight over the stay: filled where Earth is visible" />
      <Bar label="Both at once" tone="both" intervals={both} startMs={startMs} endMs={endMs} summary="Sun and Earth together over the stay: filled where both are available" />
      <div className="gx-axis" aria-hidden="true">
        <span>Start</span>
        <span>Day {Math.round(days / 2)}</span>
        <span>Day {days}</span>
      </div>
      <p className="gx-key">
        <span className="gx-key__fill" aria-hidden="true" /> Available <span className="gx-key__hatch" aria-hidden="true" /> Marginal (near the horizon) <span className="gx-key__none" aria-hidden="true" /> Not available
      </p>
    </div>
  );
}
