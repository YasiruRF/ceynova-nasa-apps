/**
 * Mission advisor logic (pure). Turns questionnaire answers into requirements, candidate start dates and a
 * ranking. The questions and the ranking rule are documented in docs/Mission_Questionnaire.md.
 * Every number comes from MetricsResult; the weights below are an assumption and are shown on screen.
 */
import { evaluate } from './scoring';
import type { ConstraintCheck, EvaluationResult, Outcome } from './scoringTypes';
import type { MetricsResult, Site } from './types';

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

export type Vehicle = 'robotic' | 'crewed';
export type Goal = 'science' | 'resources' | 'technology' | 'outreach';
export type Power = 'solar' | 'small-battery' | 'big-battery' | 'night';
export type Silence = 'never' | '6h' | '1d' | '3d' | 'any';
export type Region = 'any' | 'south-pole' | 'near-side' | 'far-side';
export type Priority = 'power' | 'comms' | 'balanced';

export interface Answers {
  vehicle: Vehicle;
  goal: Goal;
  startMs: number;
  /** Days after the earliest date that are acceptable (0 = fixed date). */
  flexDays: 0 | 14 | 30;
  stayDays: number;
  power: Power;
  silence: Silence;
  region: Region;
  includeFlat: boolean;
  priority: Priority;
  /** Recorded only: there is no slope data to score it. */
  maxSlopeDeg: number | null;
}

export const DEFAULT_ANSWERS = (startMs: number): Answers => ({
  vehicle: 'robotic', goal: 'science', startMs, flexDays: 0, stayDays: 14, power: 'small-battery',
  silence: '1d', region: 'any', includeFlat: true, priority: 'balanced', maxSlopeDeg: null,
});

/** Longest dark stretch the lander can ride out, in hours. null = no limit. */
export const DARK_LIMIT_H: Record<Power, number | null> = { solar: 0, 'small-battery': 12, 'big-battery': 72, night: null };
/** Longest silence from Earth accepted, in hours. null = no limit. */
export const SILENCE_LIMIT_H: Record<Silence, number | null> = { never: 0, '6h': 6, '1d': 24, '3d': 72, any: null };
/** Ranking weights: [Sun, Earth, both]. Assumption, shown to the user. */
export const WEIGHTS: Record<Priority, readonly [number, number, number]> = {
  power: [0.6, 0.1, 0.3], comms: [0.1, 0.6, 0.3], balanced: [0.35, 0.3, 0.35],
};

export const durationMs = (a: Answers): number => Math.max(1, a.stayDays) * DAY_MS;

export function constraintsOf(a: Answers) {
  const c: { maxDarknessMs?: number; maxEarthBlackoutMs?: number } = {};
  const d = DARK_LIMIT_H[a.power], e = SILENCE_LIMIT_H[a.silence];
  if (d !== null) c.maxDarknessMs = d * HOUR_MS;
  if (e !== null) c.maxEarthBlackoutMs = e * HOUR_MS;
  return c;
}

/** Up to five start dates from the earliest date across the flexibility window. */
export function candidateStarts(a: Answers): number[] {
  if (a.flexDays === 0) return [a.startMs];
  return [0, 1, 2, 3, 4].map((i) => a.startMs + Math.round((a.flexDays / 4) * i * DAY_MS));
}

export function regionOf(site: Pick<Site, 'latDeg' | 'lonDegEast'>): Exclude<Region, 'any'> {
  if (site.latDeg <= -75) return 'south-pole';
  const lon = ((site.lonDegEast + 540) % 360) - 180;
  return Math.abs(lon) > 90 ? 'far-side' : 'near-side';
}

export function candidateSites(a: Answers, sites: Site[]): Site[] {
  return sites.filter((s) => (a.region === 'any' || regionOf(s) === a.region) && (a.includeFlat || s.tier !== 'geometric'));
}

export interface Pick_ {
  site: Site;
  startMs: number;
  sun: number;
  earth: number;
  both: number;
  longestDarkMs: number;
  longestSilenceMs: number;
  score: number;
  outcome: Outcome | null;
  checks: ConstraintCheck[];
}

const frac = (m: MetricsResult) =>
  m.sun.status === 'complete' && m.earth.status === 'complete' && m.combined.status === 'complete'
    ? {
        sun: m.sun.values.visibleFraction.cautious, earth: m.earth.values.visibleFraction.cautious,
        both: m.combined.values.bothVisibleFraction.cautious,
        dark: m.sun.values.longestOutageMs.cautious, silence: m.earth.values.longestOutageMs.cautious,
      }
    : null;

/** One site at one start date, or null when its metrics are incomplete. */
export function pick(a: Answers, site: Site, startMs: number, metrics: MetricsResult): Pick_ | null {
  const f = frac(metrics);
  if (!f) return null;
  const c = constraintsOf(a);
  const ev: EvaluationResult | null = Object.keys(c).length ? evaluate({ durationMs: durationMs(a), constraints: c }, metrics) : null;
  const [ws, we, wb] = WEIGHTS[a.priority];
  return {
    site, startMs, sun: f.sun, earth: f.earth, both: f.both, longestDarkMs: f.dark, longestSilenceMs: f.silence,
    score: ws * f.sun + we * f.earth + wb * f.both, outcome: ev?.outcome ?? null, checks: ev?.checks ?? [],
  };
}

const RANK = { Confirmed: 0, Possible: 1, Fail: 2 } as const;
const rankOf = (p: Pick_) => (p.outcome === null ? 0 : RANK[p.outcome]);
export const better = (x: Pick_, y: Pick_): boolean => (rankOf(x) !== rankOf(y) ? rankOf(x) < rankOf(y) : x.score > y.score);

/** Best start date per site, then sites ordered best first. */
export function rank(picks: Pick_[]): Pick_[] {
  const best = new Map<string, Pick_>();
  for (const p of picks) {
    const cur = best.get(p.site.id);
    if (!cur || better(p, cur)) best.set(p.site.id, p);
  }
  return [...best.values()].sort((x, y) => (better(x, y) ? -1 : better(y, x) ? 1 : 0));
}

/** Plain sentences explaining one result, each from a computed value. */
export function whyLines(a: Answers, p: Pick_): string[] {
  const days = a.stayDays;
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const dur = (ms: number) => (ms < HOUR_MS ? `${Math.max(0, Math.round(ms / 60_000))} minutes` : ms < 48 * HOUR_MS ? `${Math.round(ms / HOUR_MS)} hours` : `${(ms / DAY_MS).toFixed(1)} days`);
  const lines: string[] = [];
  const dl = DARK_LIMIT_H[a.power];
  lines.push(
    `The Sun is above the horizon for ${pct(p.sun)} of your ${days}-day stay` +
      (p.longestDarkMs > 0 ? `; the longest dark spell is ${dur(p.longestDarkMs)}` : '; it never goes dark') +
      (dl === null ? '.' : p.longestDarkMs <= dl * HOUR_MS ? ', which your lander can ride out.' : dl === 0 ? ', and your lander cannot ride out any darkness.' : `, longer than the ${dur(dl * HOUR_MS)} your lander can manage.`),
  );
  const sl = SILENCE_LIMIT_H[a.silence];
  lines.push(
    `Earth is in direct line of sight for ${pct(p.earth)} of the stay` +
      (p.longestSilenceMs > 0 ? `; the longest silence is ${dur(p.longestSilenceMs)}` : '; contact is never lost') +
      (sl === null ? '.' : p.longestSilenceMs <= sl * HOUR_MS ? ', within what you accept.' : sl === 0 ? ', and you accept no silence.' : `, more than the ${dur(sl * HOUR_MS)} you accept.`),
  );
  lines.push(`Both Sun and Earth are available together ${pct(p.both)} of the time.`);
  return lines;
}

export const REGION_LABEL: Record<Region, string> = {
  any: 'Anywhere', 'south-pole': 'South pole', 'near-side': 'Near side', 'far-side': 'Far side',
};

/** Things the user cares about that CeyNova cannot score yet, from their own answers. */
export function notChecked(a: Answers): string[] {
  const out = ['Landing hazards (boulders, small craters): no hazard map is used.', 'Whether a communications link would actually close: only geometric line of sight is checked.'];
  out.unshift(a.maxSlopeDeg === null ? 'Surface slope: no slope data yet.' : `Your ${a.maxSlopeDeg} degree slope limit: recorded, but there is no slope data to check it against.`);
  if (a.goal === 'resources') out.push('Water ice and permanently shadowed regions: not part of this tool yet.');
  if (a.goal === 'science') out.push('Geology and science value of the site: not scored.');
  if (a.vehicle === 'crewed') out.push('Crew safety and vehicle limits: this tool is not a landing-safety assessment.');
  return out;
}
