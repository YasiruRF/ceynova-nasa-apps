import { useId, useMemo, useState, type ClipboardEvent, type FormEvent } from 'react';
import type { Site } from '../../core/types';
import { Chip, SourceTag } from '../components';
import { TIER_LABEL } from '../MoonView/labels';
import { POLE_MESSAGE, parseCoords, splitPaste } from './customCoords';
import { CUSTOM_ID, type CustomSiteResult } from './customSite';
import '../workspace.css';
import './SitePicker.css';

export interface SitePickerProps {
  /** Catalogue sites, followed by the custom point when there is one. */
  sites: Site[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  /** Called with valid coordinates; the caller resolves the tier and reports back through `custom`. */
  onCustom: (coords: { latDeg: number; lonDegEast: number }) => void;
  custom: { status: 'idle' | 'loading' | 'done'; result: CustomSiteResult | null };
}

/**
 * Site list with tier badges and custom coordinates (T3.9). The badge on the custom point is the tier
 * that was actually computed, with a plain label for how it was reached.
 */
export function SitePicker({ sites, selectedId, onSelect, onCustom, custom }: SitePickerProps) {
  const uid = useId();
  const [query, setQuery] = useState('');
  const [lat, setLat] = useState('');
  const [lon, setLon] = useState('');
  const [touched, setTouched] = useState(false);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? sites.filter((s) => s.name.toLowerCase().includes(q)) : sites;
  }, [sites, query]);

  const parsed = lat.trim() && lon.trim() ? parseCoords(lat, lon) : null;
  const error = touched && parsed && !parsed.ok ? parsed.error : null;
  const pole = parsed?.ok && parsed.poleWarning;
  const busy = custom.status === 'loading';

  const onPaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const pair = splitPaste(e.clipboardData.getData('text'));
    if (!pair) return;
    e.preventDefault();
    setLat(pair.lat);
    setLon(pair.lon);
    setTouched(true);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    const r = parseCoords(lat, lon);
    if (r.ok && !busy) onCustom(r.coords);
  };

  return (
    <div className="ws-stack">
      <div className="ws-field">
        <label className="ws-label" htmlFor={`${uid}-q`}>
          Find a site
        </label>
        <input
          id={`${uid}-q`}
          className="ws-input"
          type="search"
          autoComplete="off"
          placeholder="Name"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      {shown.length === 0 ? (
        <p className="ws-empty">No site matches that name. Clear the search or enter coordinates below.</p>
      ) : (
        <ul className="sp-list" aria-label="Landing sites">
          {shown.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                className="sp-item"
                aria-current={s.id === selectedId}
                onClick={() => onSelect(s.id)}
              >
                <span className="sp-item__name">{s.name}</span>
                <span className="sp-item__tier">{TIER_LABEL[s.tier]}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <form className="sp-custom" onSubmit={submit} noValidate>
        <h3 className="ws-h">Custom point</h3>
        <div className="ws-row" style={{ alignItems: 'flex-start' }}>
          <div className="ws-field">
            <label className="ws-label" htmlFor={`${uid}-lat`}>
              Latitude
            </label>
            <input
              id={`${uid}-lat`}
              className="ws-input"
              inputMode="decimal"
              autoComplete="off"
              placeholder="e.g. -89.54"
              value={lat}
              aria-invalid={Boolean(error)}
              aria-describedby={`${uid}-help`}
              onPaste={onPaste}
              onChange={(e) => setLat(e.target.value)}
            />
          </div>
          <div className="ws-field">
            <label className="ws-label" htmlFor={`${uid}-lon`}>
              East longitude
            </label>
            <input
              id={`${uid}-lon`}
              className="ws-input"
              inputMode="decimal"
              autoComplete="off"
              placeholder="e.g. 129.2"
              value={lon}
              aria-invalid={Boolean(error)}
              aria-describedby={`${uid}-help`}
              onPaste={onPaste}
              onChange={(e) => setLon(e.target.value)}
            />
          </div>
        </div>
        <p id={`${uid}-help`} className="ws-summary">
          Degrees, east is positive. You can paste "lat, lon" into either box.
        </p>
        {error && (
          <p className="ws-error" role="alert">
            {error}
          </p>
        )}
        {pole && (
          <p className="ws-note" data-tone="warn" role="status">
            {POLE_MESSAGE}
          </p>
        )}
        <div className="ws-row">
          <button type="submit" className="ws-btn" disabled={busy}>
            {busy ? 'Computing' : 'Use this point'}
          </button>
          <SourceTag source="assumption" />
        </div>

        {busy && <div className="ws-skeleton" style={{ height: 44 }} aria-hidden="true" />}
        {custom.status === 'done' && custom.result && (
          <div className="ws-stack" role="status" aria-live="polite">
            <div className="ws-row">
              <Chip>{TIER_LABEL[custom.result.site.tier]}</Chip>
              {selectedId !== CUSTOM_ID && (
                <button type="button" className="ws-btn ws-btn--quiet" onClick={() => onSelect(CUSTOM_ID)}>
                  Show point
                </button>
              )}
            </div>
            <p className="ws-note" data-tone={custom.result.site.tier === 'geometric' ? 'warn' : undefined}>
              {custom.result.note}
            </p>
          </div>
        )}
      </form>
    </div>
  );
}
