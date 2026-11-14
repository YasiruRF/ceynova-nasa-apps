/**
 * Site picker and custom coordinates (T3.9; Part02, Part05, CONTRACTS section 5).
 *
 * Lists the curated sites with their tier, accepts a custom latitude and longitude (east-positive,
 * paste "−85.3, 31.2" into either box), and reports the horizon the app will really use. The badge
 * in the result always shows the tier of that horizon; when terrain was wanted but is not available
 * the result is geometric and says why. Nothing here breaks when the backend is down.
 */

import { useCallback, useEffect, useRef, useState, type ClipboardEvent } from 'react';
import { nearPole, parseLatLon, parsePastedPair, poleWarning } from '../../core/coords';
import type { LanderClass, Site, Tier } from '../../core/types';
import { fetchCustomHorizon } from '../../data/backendClient';
import { loadCuratedHorizon, loadSites } from '../../data/sites';
import { resolveHorizon, TIER_LABEL, type ResolveDeps, type ResolvedHorizon, type SiteChoice } from '../../data/siteHorizon';
import { Alert, SourceTag } from '../components';
import './SitePicker.css';

const defaultDeps: ResolveDeps = {
  loadCurated: (id, cls) => loadCuratedHorizon(id, cls),
  fetchCustom: (lat, lon, h, cls) => fetchCustomHorizon(lat, lon, h, cls),
};

export function TierBadge({ tier }: { tier: Tier }) {
  return (
    <span className={`cn-tier cn-tier--${tier === 'geometric' ? 'geometric' : 'terrain'}`} data-tier={tier}>
      {TIER_LABEL[tier]}
    </span>
  );
}

export interface SitePickerProps {
  landerClass: LanderClass;
  /** Called with every resolved result (also after a fallback). */
  onResolved?: (r: ResolvedHorizon) => void;
  /** For tests and the lab page; the app uses the real loaders. */
  deps?: ResolveDeps;
  sites?: Site[];
}

/** Splits "https://x/y (note)" into the link and the rest, so only the URL is a link. */
function SourceText({ text }: { text: string }) {
  const m = text.match(/^(https?:\/\/\S+)(.*)$/);
  if (!m) return <>{text}</>;
  return (
    <>
      <a href={m[1]} target="_blank" rel="noreferrer">{m[1]}</a>
      {m[2]}
    </>
  );
}

export function SitePicker({ landerClass, onResolved, deps = defaultDeps, sites: givenSites }: SitePickerProps) {
  const [sites, setSites] = useState<Site[] | null>(givenSites ?? null);
  const [sitesError, setSitesError] = useState<string | null>(null);
  const [choice, setChoice] = useState<SiteChoice | null>(null);
  const [result, setResult] = useState<ResolvedHorizon | null>(null);
  const [busy, setBusy] = useState(false);
  const [latText, setLatText] = useState('');
  const [lonText, setLonText] = useState('');
  const [inputError, setInputError] = useState<string | null>(null);
  const requestId = useRef(0);

  useEffect(() => {
    if (givenSites) return;
    let live = true;
    loadSites()
      .then((s) => live && setSites(s))
      .catch(() => live && setSitesError('The site list could not be loaded. Custom coordinates still work.'));
    return () => {
      live = false;
    };
  }, [givenSites]);

  // Resolve whenever the choice or the lander class changes. Only the newest request may report back.
  useEffect(() => {
    if (!choice) return;
    const id = ++requestId.current;
    setBusy(true);
    resolveHorizon(choice, landerClass, deps)
      .then((r) => {
        if (id !== requestId.current) return;
        setResult(r);
        onResolved?.(r);
      })
      .finally(() => {
        if (id === requestId.current) setBusy(false);
      });
  }, [choice, landerClass, deps, onResolved]);

  const submitCustom = useCallback(() => {
    const p = parseLatLon(latText, lonText);
    if (!p.ok) {
      setInputError(p.message);
      return;
    }
    setInputError(null);
    setChoice({ kind: 'custom', latDeg: p.latDeg, lonDegEast: p.lonDegEast });
  }, [latText, lonText]);

  const onPaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData('text');
    const p = parsePastedPair(text);
    if (p.ok) {
      e.preventDefault();
      setLatText(String(p.latDeg));
      setLonText(String(p.lonDegEast));
      setInputError(null);
    }
  };

  const typed = parseLatLon(latText, lonText);
  const livePoleWarning = typed.ok && nearPole(typed.latDeg) ? poleWarning(typed.latDeg, typed.lonDegEast) : null;
  const selectedId = choice?.kind === 'curated' ? choice.site.id : null;

  return (
    <div className="cn-sitepicker">
      <p className="cn-hud cn-sitepicker__heading">Curated sites</p>
      {sitesError && <p className="cn-sitepicker__note">{sitesError}</p>}
      {!sites && !sitesError && <p className="cn-sitepicker__note">Loading sites…</p>}
      {sites && (
        <ul className="cn-sitepicker__list">
          {sites.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                className="cn-sitepicker__site"
                aria-pressed={selectedId === s.id}
                onClick={() => setChoice({ kind: 'curated', site: s })}
              >
                <span className="cn-sitepicker__name">{s.name}</span>
                <span className="cn-sitepicker__meta">
                  <TierBadge tier={s.tier} />
                  {!s.verified && <span className="cn-sitepicker__unverified">Coordinates not yet checked</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <p className="cn-hud cn-sitepicker__heading">Custom point</p>
      <form
        className="cn-sitepicker__custom"
        onSubmit={(e) => {
          e.preventDefault();
          submitCustom();
        }}
      >
        <label>
          <span>Latitude °</span>
          <input inputMode="decimal" value={latText} placeholder="−85.3" onPaste={onPaste}
            onChange={(e) => setLatText(e.target.value)} aria-describedby="cn-coord-hint" />
        </label>
        <label>
          <span>Longitude ° E</span>
          <input inputMode="decimal" value={lonText} placeholder="31.2" onPaste={onPaste}
            onChange={(e) => setLonText(e.target.value)} aria-describedby="cn-coord-hint" />
        </label>
        <button type="submit" className="cn-sitepicker__go">Use point</button>
      </form>
      <p id="cn-coord-hint" className="cn-sitepicker__note">
        Degrees, south negative, longitude east-positive from −180 to 180. You can paste “−85.3, 31.2”. Terrain-aware only from 80°S to the pole.
      </p>
      {inputError && <p className="cn-sitepicker__error" role="status">{inputError}</p>}
      {livePoleWarning && choice?.kind !== 'curated' && !result?.poleWarning && <Alert>{livePoleWarning}</Alert>}

      <div className="cn-sitepicker__result" aria-live="polite">
        {busy && <p className="cn-sitepicker__note">{choice?.kind === 'custom' ? 'Asking the terrain service…' : 'Loading horizon…'}</p>}
        {result && !busy && (
          <>
            <p className="cn-sitepicker__resultname">{result.label}</p>
            <p className="cn-sitepicker__meta">
              <TierBadge tier={result.tier} />
              <span className="cn-sitepicker__note">
                {result.latDeg}°, {result.lonDegEast}° E
              </span>
            </p>
            <p className="cn-sitepicker__meta cn-sitepicker__note">
              <span>Observer height {result.horizon.observerHeightM} m: an example, not a sourced lander height</span>
              <SourceTag source="assumption" />
            </p>
            {result.fallback && (
              <p className="cn-sitepicker__fallback" role="status">
                Showing a flat horizon (geometric): {result.fallback}.
              </p>
            )}
            {result.horizon.partial && (
              <p className="cn-sitepicker__note">Part of this horizon is beyond the terrain data and is treated as unknown.</p>
            )}
            {result.poleWarning && <Alert>{result.poleWarning}</Alert>}
            {result.site && (
              <p className="cn-sitepicker__note">
                Source:{' '}
                <SourceText text={result.site.coordSource} />
                {result.site.coordNote ? ` · ${result.site.coordNote}` : ''}
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
