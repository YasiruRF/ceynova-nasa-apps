/**
 * Site lab (T3.9): a dev-only test page for the site picker. Open
 * http://localhost:5173/site-lab.html with `npm run dev`.
 *
 * "Mock terrain service" replaces the backend with a stand-in that returns the Shackleton rim file
 * relabelled as an 80 m reply. It exists only to show the success path while the real backend's
 * /horizon is not built (T1.7), and the page says MOCK whenever it is on.
 */

import { StrictMode, useCallback, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../tokens.css';
import '../components/components.css';
import type { LanderClass } from '../../core/types';
import { fetchCustomHorizon } from '../../data/backendClient';
import { dataUrl } from '../../data/dataBase';
import { parseHorizonJson } from '../../data/horizonJson';
import { loadCuratedHorizon } from '../../data/sites';
import type { ResolveDeps, ResolvedHorizon } from '../../data/siteHorizon';
import { Panel } from '../components';
import { SitePicker } from '../SitePicker';

declare global {
  interface Window { __siteLab?: { last: ResolvedHorizon | null; count: number } }
}
window.__siteLab = { last: null, count: 0 };

function Lab() {
  const [landerClass, setLanderClass] = useState<LanderClass>('medium');
  const [mock, setMock] = useState(false);
  const [last, setLast] = useState<ResolvedHorizon | null>(null);

  const deps = useMemo<ResolveDeps>(() => ({
    loadCurated: (id, cls) => loadCuratedHorizon(id, cls),
    fetchCustom: mock
      ? async (_lat, _lon, _h, cls) => {
          const raw = await (await fetch(dataUrl('horizon/shackleton_rim_medium.json'))).json();
          return { ok: true, profile: parseHorizonJson({ ...raw, resolution_m: 80 }, { siteId: 'custom', landerClass: cls }) };
        }
      : (lat, lon, h, cls) => fetchCustomHorizon(lat, lon, h, cls),
  }), [mock]);

  const onResolved = useCallback((r: ResolvedHorizon) => {
    window.__siteLab = { last: r, count: (window.__siteLab?.count ?? 0) + 1 };
    setLast(r);
  }, []);

  const h = last?.horizon;
  let min = Infinity, max = -Infinity, valid = 0;
  if (h) for (let i = 0; i < h.n; i++) {
    if (h.valid[i]) { valid++; min = Math.min(min, h.elevationDeg[i]); max = Math.max(max, h.elevationDeg[i]); }
  }

  return (
    <main style={{ padding: 16, maxWidth: 480, margin: '0 auto', color: 'var(--text-primary)', fontFamily: 'var(--font-sans)' }}>
      <h1 style={{ fontWeight: 200, fontSize: 'var(--text-xl)', margin: '0 0 4px' }}>Site lab</h1>
      <p className="cn-hud" style={{ margin: '0 0 12px' }}>Test page for T3.9{mock ? ' · MOCK terrain service on' : ''}</p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', margin: '0 0 12px', fontSize: 'var(--text-sm)' }}>
        <label>Lander class{' '}
          <select value={landerClass} onChange={(e) => setLanderClass(e.target.value as LanderClass)}>
            <option value="small">small</option><option value="medium">medium</option><option value="large">large</option>
          </select>
        </label>
        <label><input type="checkbox" checked={mock} onChange={(e) => setMock(e.target.checked)} /> Mock terrain service (test only)</label>
      </div>
      <Panel title="Site">
        <SitePicker landerClass={landerClass} deps={deps} onResolved={onResolved} />
      </Panel>
      {last && h && (
        <pre style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--text-xs)', color: 'var(--text-data)', whiteSpace: 'pre-wrap' }}>
{`computed tier: ${last.tier}${mock && last.site === null && last.tier !== 'geometric' ? '  (MOCK reply)' : ''}
resolution: ${h.resolutionM === null ? 'none (flat)' : `${h.resolutionM} m`}
valid azimuths: ${valid}/${h.n}
horizon elevation: ${min.toFixed(2)} to ${max.toFixed(2)} deg
fallback: ${last.fallback ?? 'none'}`}
        </pre>
      )}
    </main>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Lab />
  </StrictMode>,
);
