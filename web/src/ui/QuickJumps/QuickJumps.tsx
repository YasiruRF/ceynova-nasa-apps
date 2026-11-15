import { useEffect, useId, useState } from 'react';
import { EPHEMERIS_COVERAGE_YEARS } from '../../core/config';
import type { Site } from '../../core/types';
import { SourceTag } from '../components';
import { formatUtc } from '../MoonView/labels';
import '../workspace.css';
import '../Compare/Compare.css';

const DAY_MS = 86_400_000;
const MIN_DATE = '1969-01-01';
const MAX_DATE = '2040-12-01';
const MIN_DAYS = 1;
const MAX_DAYS = 365;

/**
 * Apollo landing dates (T5.5). Checked against the NASA NSSDC mission records on 2026-11-15:
 * https://nssdc.gsfc.nasa.gov/planetary/lunar/apollo.html ("Landed on Moon 20 July 1969",
 * "30 July 1971", "11 December 1972") and .../apolloland.html (same dates). Those pages give no
 * time of day, so a jump starts at 00:00 UTC on the landing date.
 */
export const APOLLO_LANDING_DATES: Readonly<Record<string, string>> = {
  apollo11: '1969-07-20',
  apollo15: '1971-07-30',
  apollo17: '1972-12-11',
};
export const APOLLO_DATE_SOURCE = 'https://nssdc.gsfc.nasa.gov/planetary/lunar/apollo.html';

export interface QuickJump { siteId: string; label: string; startMs: number; source: string; }

/** One jump per site with a sourced landing date: sites.json `date_landed_utc`, or the NSSDC Apollo dates. */
export function quickJumps(sites: readonly Site[]): QuickJump[] {
  const out: QuickJump[] = [];
  for (const s of sites) {
    const date = s.dateLandedUtc ?? APOLLO_LANDING_DATES[s.id];
    if (!date) continue;
    const startMs = Date.parse(date.slice(0, 10) + 'T00:00:00Z');
    if (!Number.isFinite(startMs)) continue;
    out.push({ siteId: s.id, label: s.name, startMs, source: s.dateLandedUtc ? s.coordSource : APOLLO_DATE_SOURCE });
  }
  return out.sort((a, b) => a.startMs - b.startMs);
}

const DURATIONS: ReadonlyArray<{ days: number; label: string }> = [
  { days: 3, label: '3 days' },
  { days: 14, label: '14 Earth days' },
  { days: 29.5, label: 'Full day/night cycle (~29.5 days)' },
];

const isoDate = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export interface QuickJumpsProps {
  sites: Site[];
  windowStartMs: number;
  windowDurationMs: number;
  /** Moves the clock window. The caller loads the ephemeris years and reports failure through `error`. */
  onWindow: (startMs: number, durationMs: number, siteId?: string) => void;
  /** Why the last change was refused (for example a year with no ephemeris file), or null. */
  error: string | null;
  busy: boolean;
  /** Copies a permalink to the current scenario, mode and clock time (T5.6). */
  onCopyLink?: () => void;
}

/**
 * Date and window (T5.5, Part 5): the mission window's start date and length, plus quick-jumps to
 * the landing date of every site that has a sourced one. A date outside the generated ephemeris
 * years is refused with a message; nothing is extrapolated.
 */
export function QuickJumps({ sites, windowStartMs, windowDurationMs, onWindow, error, busy, onCopyLink }: QuickJumpsProps) {
  const uid = useId();
  const [copied, setCopied] = useState(false);
  const jumps = quickJumps(sites);
  // The fields keep what the user is typing; the window only moves once the value is a complete, valid one.
  // They are never disabled while a window loads, so typing is never interrupted.
  const [dateDraft, setDateDraft] = useState(isoDate(windowStartMs));
  const [lenDraft, setLenDraft] = useState(String(windowDurationMs / DAY_MS));
  useEffect(() => setDateDraft(isoDate(windowStartMs)), [windowStartMs]);
  useEffect(() => setLenDraft(String(windowDurationMs / DAY_MS)), [windowDurationMs]);
  const years = EPHEMERIS_COVERAGE_YEARS.map(({ first, last }) => (first === last ? `${first}` : `${first} to ${last}`)).join(', ');
  return (
    <div className="ws-stack">
      <div className="ws-field">
        <label className="ws-label" htmlFor={`${uid}-d`}>Window starts (UTC date)</label>
        <input
          id={`${uid}-d`}
          className="ws-input"
          type="date"
          min={MIN_DATE}
          max={MAX_DATE}
          value={dateDraft}
          onChange={(e) => {
            const v = e.target.value;
            setDateDraft(v);
            const ms = Date.parse(`${v}T00:00:00Z`);
            if (Number.isFinite(ms) && v >= MIN_DATE && v <= MAX_DATE && ms !== windowStartMs) onWindow(ms, windowDurationMs);
          }}
        />
      </div>
      <div className="ws-field">
        <label className="ws-label" htmlFor={`${uid}-len`}>Window length in Earth days (one lunar day and night is 29.5 days)</label>
        <input
          id={`${uid}-len`}
          className="ws-input"
          type="number"
          inputMode="decimal"
          min={MIN_DAYS}
          max={MAX_DAYS}
          step={0.5}
          value={lenDraft}
          onChange={(e) => {
            const v = e.target.value;
            setLenDraft(v);
            const days = Number(v);
            if (v.trim() !== '' && Number.isFinite(days) && days >= MIN_DAYS && days <= MAX_DAYS && days * DAY_MS !== windowDurationMs) {
              onWindow(windowStartMs, Math.round(days * DAY_MS));
            }
          }}
        />
        <div className="cmp-seg" role="group" aria-label="Common window lengths">
          {DURATIONS.map((d) => (
            <button key={d.days} type="button" aria-pressed={Math.abs(windowDurationMs - d.days * DAY_MS) < 1000} className="cmp-seg__btn" onClick={() => onWindow(windowStartMs, d.days * DAY_MS)}>
              {d.label}
            </button>
          ))}
        </div>
      </div>
      <button type="button" className="ws-btn ws-btn--quiet" onClick={() => onWindow(Date.now(), windowDurationMs)}>
        Back to today
      </button>
      {onCopyLink && (
        <button
          type="button"
          className="ws-btn ws-btn--quiet"
          onClick={() => {
            onCopyLink();
            setCopied(true);
          }}
        >
          {copied ? 'Link copied' : 'Copy link to this scenario'}
        </button>
      )}
      {error && <p className="ws-note" data-tone="warn" role="alert">{error}</p>}
      <p className="ws-summary">Sun and Earth positions are available for {years}. Times are UTC.</p>

      <section aria-label="Quick-jumps to landing dates">
        <h3 className="ws-h">Jump to a landing date</h3>
        <ul className="ws-stack" style={{ listStyle: 'none', margin: 0, padding: 0, gap: 6 }}>
          {jumps.map((j) => (
            <li key={j.siteId}>
              <button type="button" className="ws-btn ws-btn--quiet ws-btn--wrap" disabled={busy} title={`Date source: ${j.source}`} onClick={() => onWindow(j.startMs, windowDurationMs, j.siteId)}>
                {j.label} · {isoDate(j.startMs)}
              </button>
            </li>
          ))}
        </ul>
        <div className="ws-row"><SourceTag source="nasa" /></div>
        <p className="ws-summary">
          Dates come from the mission records cited for each site (hover a button). A jump selects the site and starts the window at 00:00 UTC on that date; the time of day of landing is not used. Now showing {formatUtc(windowStartMs)}.
        </p>
      </section>
    </div>
  );
}
