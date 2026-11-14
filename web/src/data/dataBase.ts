/**
 * Where the app's own data files are served (docs/API_KEYS.md: VITE_DATA_BASE_URL, default /data).
 * ephemeris/<year>.bin, horizon/<site>_<class>.json and sites.json live under it.
 */

export const DATA_BASE_URL: string = (import.meta.env.VITE_DATA_BASE_URL || '/data').replace(/\/$/, '');

/** URL of a data file, e.g. dataUrl('sites.json') -> '/data/sites.json'. */
export function dataUrl(relPath: string): string {
  return `${DATA_BASE_URL}/${relPath.replace(/^\//, '')}`;
}
