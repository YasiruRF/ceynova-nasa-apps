import type { BodyName } from '../core/types';

/**
 * MOCK. A made-up clearance curve (degrees above the horizon) per site and body.
 * It is not computed from any NASA data and must never be shown without the
 * Mock data badge. It only has the right general rhythm: the Sun curve repeats
 * about once a month, the Earth curve wobbles slowly around a fixed offset.
 */

const DAY_MS = 86_400_000;
/** Rhythm of the fake curves, in days. Chosen to look plausible; not a NASA value. */
const SUN_PERIOD_D = 29.53;
const EARTH_PERIOD_D = 27.3;

/** Deterministic 0..1 value from a string (FNV-1a), so a site always looks the same. */
export function seed01(key: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) / 0x1_0000_0000;
}

const TAU = Math.PI * 2;

export function mockClearanceDeg(body: BodyName, siteId: string, tMs: number): number {
  const a = seed01(`${siteId}:${body}:a`);
  const b = seed01(`${siteId}:${body}:b`);
  const c = seed01(`${siteId}:${body}:c`);
  const d = tMs / DAY_MS;
  if (body === 'sun') {
    const amp = 1.5 + a * 6;
    const offset = (b - 0.4) * 3;
    return (
      offset +
      amp * Math.sin((TAU * d) / SUN_PERIOD_D + TAU * c) +
      0.35 * Math.sin((TAU * d) / 3.1 + TAU * a)
    );
  }
  const amp = 2 + a * 4;
  const offset = (b - 0.35) * 6;
  return (
    offset +
    amp * Math.sin((TAU * d) / EARTH_PERIOD_D + TAU * c) +
    0.25 * Math.sin((TAU * d) / 4.3 + TAU * b)
  );
}
