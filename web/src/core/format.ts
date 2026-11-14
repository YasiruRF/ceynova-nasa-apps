/**
 * Plain-language formatting of durations and shares, shared by the UI and by the difference chips in
 * core/scenario.ts. Pure text; the numbers come in already computed.
 */

const MIN_MS = 60_000;
const HOUR_MS = 3_600_000;

/** "45 min", "17 h 30 min", "3 d 4 h". Never rounds a non-zero duration to nothing. */
export function formatDuration(ms: number): string {
  if (!(ms > 0)) return '0 min';
  if (ms < HOUR_MS) {
    const m = Math.max(1, Math.round(ms / MIN_MS));
    return m === 60 ? '1 h' : `${m} min`;
  }
  if (ms < 48 * HOUR_MS) {
    const h = Math.floor(ms / HOUR_MS);
    const m = Math.round((ms - h * HOUR_MS) / MIN_MS);
    return m === 0 || m === 60 ? `${m === 60 ? h + 1 : h} h` : `${h} h ${m} min`;
  }
  const d = Math.floor(ms / (24 * HOUR_MS));
  const h = Math.round((ms - d * 24 * HOUR_MS) / HOUR_MS);
  return h === 0 ? `${d} d` : h === 24 ? `${d + 1} d` : `${d} d ${h} h`;
}

export function formatPercent(fraction: number): string {
  const p = fraction * 100;
  if (p > 0 && p < 1) return '<1%';
  if (p > 99 && p < 100) return '>99%';
  return `${Math.round(p)}%`;
}
