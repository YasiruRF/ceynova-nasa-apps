import type { Site, Tier } from '../../core/types';
import type { Source } from '../components';

/** Tier badge text. Every pin carries its tier as a visible label (Part 2). */
export const TIER_LABEL: Record<Tier, string> = {
  terrain_20m: 'Terrain-aware · 20 m',
  terrain_60m: 'Terrain-aware · 60 m',
  terrain_80m: 'Terrain-aware · 80 m',
  geometric: 'Geometric · flat horizon',
};

/** Pin label: the site name without its bracketed qualifier, which the card shows in full. */
export function shortName(name: string): string {
  return name.replace(/\s*\([^)]*\)\s*$/, '');
}

const KIND_LABEL: Record<string, string> = {
  touchdown: 'Touchdown point',
  target: 'Target point',
  representative: 'Representative point',
  tile_centre: 'Tile centre',
  custom: 'Custom point',
};

export function coordKindLabel(kind: string): string {
  return KIND_LABEL[kind] ?? kind;
}

/**
 * Source tag for a site's coordinates. A point this project picked from a NASA
 * product is derived. A published point is tagged NASA data only when its source
 * is a nasa.gov page; anything else gets no tag and shows its citation instead.
 */
export function coordSourceTag(site: Pick<Site, 'coordKind' | 'coordSource'>): Source | null {
  if (site.coordKind === 'representative' || site.coordKind === 'tile_centre') return 'derived';
  return /(^|[/.])nasa\.gov/i.test(site.coordSource) ? 'nasa' : null;
}

export function formatLat(latDeg: number): string {
  return `${Math.abs(latDeg).toFixed(3)}° ${latDeg < 0 ? 'S' : 'N'}`;
}

/** East-positive, as in CONTRACTS section 1. */
export function formatLonEast(lonDegEast: number): string {
  return `${lonDegEast.toFixed(3)}° E`;
}

export function formatUtc(tMs: number): string {
  return `${new Date(tMs).toISOString().replace('T', ' ').slice(0, 16)} UTC`;
}
