/**
 * Mission planner logic (pure): requirements, outcome classification, launch-window search over the
 * delay-explorer series, the four-state operations schedule, the Markdown brief and the permalink codec.
 *
 * Every limit here is the user's own assumption, never a NASA threshold. Outcomes are cautious-first:
 * Confirmed passes on the cautious reading, Possible only on the optimistic reading, otherwise Fail.
 * Sun above terrain horizon and line of sight to Earth are geometric; they are not a power figure, a radio
 * link or a landing-safety assessment. Wording follows the fixed vocabulary in CONTRACTS section 10.
 */
import type { Interval, MetricsResult, Site, Tier, DelayPoint } from './types';

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
export type Outcome = 'Confirmed' | 'Possible' | 'Fail';

// ---- requirements ------------------------------------------------------------------------------------

export type Vehicle = 'robotic' | 'crewed';
export type Goal = 'science' | 'resources' | 'technology' | 'outreach';
export type Region = 'any' | 'south-pole' | 'near-side' | 'far-side';
export type Priority = 'power' | 'comms' | 'balanced';
export type CommsMode = 'dte' | 'relay';
export type PresetId = 'micro_rover_3d' | 'clps_lander_14d' | 'sustained_base_28d' | 'custom';

export interface Preset {
  id: PresetId;
  label: string;
  durationDays?: number;
  minSunPct?: number;
  maxDarknessHrs?: number;
  minEarthPct?: number;
}
/** Starting points the user can change. All values are assumptions. */
export const PRESETS: readonly Preset[] = [
  { id: 'micro_rover_3d', label: '3d Micro-Rover', durationDays: 3, minSunPct: 55, maxDarknessHrs: 24, minEarthPct: 40 },
  { id: 'clps_lander_14d', label: '14d CLPS Lander', durationDays: 14, minSunPct: 65, maxDarknessHrs: 48, minEarthPct: 50 },
  { id: 'sustained_base_28d', label: '28d Sustained Base', durationDays: 28, minSunPct: 75, maxDarknessHrs: 72, minEarthPct: 60 },
  { id: 'custom', label: 'Custom Hardware Spec' },
];
export const DURATIONS = [3, 7, 14, 28] as const;

export interface PlannerState {
  // About the mission (docs/Mission_Questionnaire.md)
  vehicle: Vehicle;
  goal: Goal;
  region: Region;
  includeFlat: boolean;
  /** Recorded only: there is no slope data to score it against. */
  maxSlopeDeg: number | null;
  priority: Priority;
  // Step 1: spacecraft limits
  presetId: PresetId;
  minSunPct: number;
  maxDarknessHrs: number;
  minEarthPct: number;
  // Step 2: trade-offs
  siteId: string | null;
  durationDays: number;
  /** Recorded only: the horizon files are for a fixed 2 m lander, so this does not change any result. */
  mastM: number;
  comms: CommsMode;
  /** Earliest touchdown date considered; the 365-day search starts here. */
  startMs: number;
  /** The launch window the user loaded, or null. */
  windowStartMs: number | null;
  /** Days from launch to touchdown. An assumption: Apollo 11 took about 4 days. */
  transitDays: number;
}

export const defaultPlanner = (startMs: number, siteId: string | null = null): PlannerState => ({
  vehicle: 'robotic', goal: 'science', region: 'any', includeFlat: true, maxSlopeDeg: null, priority: 'balanced',
  presetId: 'clps_lander_14d', minSunPct: 65, maxDarknessHrs: 48, minEarthPct: 50,
  siteId, durationDays: 14, mastM: 2, comms: 'dte', startMs, windowStartMs: null, transitDays: 4,
});

export function applyPreset(s: PlannerState, id: PresetId): PlannerState {
  const p = PRESETS.find((x) => x.id === id);
  if (!p || id === 'custom') return { ...s, presetId: 'custom' };
  return { ...s, presetId: id, durationDays: p.durationDays ?? s.durationDays, minSunPct: p.minSunPct ?? s.minSunPct, maxDarknessHrs: p.maxDarknessHrs ?? s.maxDarknessHrs, minEarthPct: p.minEarthPct ?? s.minEarthPct };
}
/** Editing a limit by hand turns the preset into a custom spec. */
export const edit = (s: PlannerState, patch: Partial<PlannerState>): PlannerState => ({ ...s, ...patch, presetId: 'custom' });

export const durationMs = (s: Pick<PlannerState, 'durationDays'>): number => s.durationDays * DAY_MS;
/** With a relay assumed the Earth limit is relaxed, so it is not checked. */
export const earthChecked = (s: Pick<PlannerState, 'comms' | 'minEarthPct'>): boolean => s.comms === 'dte' && s.minEarthPct > 0;

// ---- classification ----------------------------------------------------------------------------------

export interface Pair { cautious: number; optimistic: number }
export interface Check {
  key: 'sun' | 'darkness' | 'earth';
  label: string;
  unit: '%' | 'h';
  comparison: 'min' | 'max';
  limit: number;
  /** In the display unit (percent or hours). */
  value: Pair;
  passCautious: boolean;
  passOptimistic: boolean;
}
export interface Reading {
  outcome: Outcome;
  checks: Check[];
  sunPct: Pair;
  earthPct: Pair;
  bothPct: Pair;
  darknessHrs: Pair;
  earthBlackoutHrs: Pair;
}

const pct = (p: { cautious: number; optimistic: number }): Pair => ({ cautious: p.cautious * 100, optimistic: p.optimistic * 100 });
const hrs = (p: { cautious: number; optimistic: number }): Pair => ({ cautious: p.cautious / HOUR_MS, optimistic: p.optimistic / HOUR_MS });

/** Reads the metrics into display units, or null when any section is incomplete (never guessed). */
export function readMetrics(m: MetricsResult): Omit<Reading, 'outcome' | 'checks'> | null {
  if (m.sun.status !== 'complete' || m.earth.status !== 'complete' || m.combined.status !== 'complete') return null;
  return {
    sunPct: pct(m.sun.values.visibleFraction), earthPct: pct(m.earth.values.visibleFraction), bothPct: pct(m.combined.values.bothVisibleFraction),
    darknessHrs: hrs(m.sun.values.longestOutageMs), earthBlackoutHrs: hrs(m.earth.values.longestOutageMs),
  };
}

export function classify(s: Pick<PlannerState, 'minSunPct' | 'maxDarknessHrs' | 'minEarthPct' | 'comms'>, m: MetricsResult): Reading | null {
  const r = readMetrics(m);
  if (!r) return null;
  const mk = (key: Check['key'], label: string, unit: Check['unit'], comparison: Check['comparison'], limit: number, value: Pair): Check => ({
    key, label, unit, comparison, limit, value,
    passCautious: comparison === 'min' ? value.cautious >= limit : value.cautious <= limit,
    passOptimistic: comparison === 'min' ? value.optimistic >= limit : value.optimistic <= limit,
  });
  const checks = [
    mk('sun', 'Sun above terrain horizon', '%', 'min', s.minSunPct, r.sunPct),
    mk('darkness', 'Longest continuous darkness', 'h', 'max', s.maxDarknessHrs, r.darknessHrs),
  ];
  if (earthChecked(s)) checks.push(mk('earth', 'Line of sight to Earth', '%', 'min', s.minEarthPct, r.earthPct));
  const outcome: Outcome = checks.every((c) => c.passCautious) ? 'Confirmed' : checks.every((c) => c.passOptimistic) ? 'Possible' : 'Fail';
  return { ...r, outcome, checks };
}

// ---- site triage and ranking -------------------------------------------------------------------------

export const WEIGHTS: Record<Priority, readonly [number, number, number]> = { power: [0.6, 0.1, 0.3], comms: [0.1, 0.6, 0.3], balanced: [0.35, 0.3, 0.35] };

export function regionOf(site: Pick<Site, 'latDeg' | 'lonDegEast'>): Exclude<Region, 'any'> {
  if (site.latDeg <= -75) return 'south-pole';
  const lon = ((site.lonDegEast + 540) % 360) - 180;
  return Math.abs(lon) > 90 ? 'far-side' : 'near-side';
}
export const candidateSites = (s: PlannerState, sites: Site[]): Site[] =>
  sites.filter((x) => (s.region === 'any' || regionOf(x) === s.region) && (s.includeFlat || x.tier !== 'geometric'));

export interface SitePick { site: Site; startMs: number; reading: Reading; score: number }
export function pickSite(s: PlannerState, site: Site, startMs: number, m: MetricsResult): SitePick | null {
  const reading = classify(s, m);
  if (!reading) return null;
  const [ws, we, wb] = WEIGHTS[s.priority];
  return { site, startMs, reading, score: (ws * reading.sunPct.cautious + we * reading.earthPct.cautious + wb * reading.bothPct.cautious) / 100 };
}
const RANK = { Confirmed: 0, Possible: 1, Fail: 2 } as const;
export const better = (x: SitePick, y: SitePick): boolean => (x.reading.outcome !== y.reading.outcome ? RANK[x.reading.outcome] < RANK[y.reading.outcome] : x.score > y.score);
export const rankSites = (picks: SitePick[]): SitePick[] => [...picks].sort((x, y) => (better(x, y) ? -1 : better(y, x) ? 1 : 0));
export type SortKey = 'sun' | 'earth' | 'both' | 'darkness';
const SORT_VALUE: Record<SortKey, (p: SitePick) => number> = {
  sun: (p) => p.reading.sunPct.cautious,
  earth: (p) => p.reading.earthPct.cautious,
  both: (p) => p.reading.bothPct.cautious,
  darkness: (p) => -p.reading.darknessHrs.cautious,
};
/** Meets / may meet / does not meet first, then the one metric the user chose. No composite score. */
export const sortPicks = (picks: SitePick[], key: SortKey): SitePick[] =>
  [...picks].sort((x, y) => RANK[x.reading.outcome] - RANK[y.reading.outcome] || SORT_VALUE[key](y) - SORT_VALUE[key](x));
export const triage = (picks: SitePick[]): Record<Outcome, number> => ({
  Confirmed: picks.filter((p) => p.reading.outcome === 'Confirmed').length,
  Possible: picks.filter((p) => p.reading.outcome === 'Possible').length,
  Fail: picks.filter((p) => p.reading.outcome === 'Fail').length,
});

// ---- launch-window search ----------------------------------------------------------------------------

export type DayClass = Outcome | 'Incomplete';
export interface WindowLimits { minSunPct: number; maxDarknessHrs: number; durationDays: number }

/** One start date from the delay series. The darkness reading is cautious only, so Possible means the optimistic Sun share meets the limit. */
export function classifyDay(l: WindowLimits, p: DelayPoint): { cls: DayClass; sunC: number; sunO: number; darkHrs: number } {
  if (p.status !== 'complete') return { cls: 'Incomplete', sunC: NaN, sunO: NaN, darkHrs: NaN };
  const span = p.endMs - p.startMs;
  const sunC = p.sunFractionCautious * 100;
  const sunO = ((p.knownDurationsMs.clear + p.knownDurationsMs.marginal) / span) * 100;
  const darkHrs = p.longestDarknessMs / HOUR_MS;
  const darkOk = darkHrs <= l.maxDarknessHrs;
  const cls: DayClass = darkOk && sunC >= l.minSunPct ? 'Confirmed' : darkOk && sunO >= l.minSunPct ? 'Possible' : 'Fail';
  return { cls, sunC, sunO, darkHrs };
}

const OUTCOME_ORDER: Record<Outcome, number> = { Confirmed: 0, Possible: 1, Fail: 2 };

/** Line of sight to Earth for one start day, read from the same one-pass series as the Sun. */
export function earthDayPct(e: DelayPoint): Pair | null {
  if (e.status !== 'complete') return null;
  const span = e.endMs - e.startMs;
  return { cautious: e.sunFractionCautious * 100, optimistic: ((e.knownDurationsMs.clear + e.knownDurationsMs.marginal) / span) * 100 };
}

/**
 * A start day judged on the Sun limits and, when an Earth series is given and Earth is checked, on the Earth limit too.
 * The weaker of the two outcomes wins, so a Confirmed day is Confirmed against every limit that was checked.
 */
export function classifyDayFull(
  l: WindowLimits & { minEarthPct?: number; comms?: CommsMode }, p: DelayPoint, e?: DelayPoint,
): ReturnType<typeof classifyDay> {
  const base = classifyDay(l, p);
  const min = l.minEarthPct ?? 0;
  if (!e || base.cls === 'Incomplete' || l.comms !== 'dte' || min <= 0) return base;
  const pct = earthDayPct(e);
  if (!pct) return { ...base, cls: 'Incomplete' };
  const earthCls: Outcome = pct.cautious >= min ? 'Confirmed' : pct.optimistic >= min ? 'Possible' : 'Fail';
  return { ...base, cls: OUTCOME_ORDER[earthCls] > OUTCOME_ORDER[base.cls] ? earthCls : base.cls };
}

export interface RankedLaunchWindow {
  startEpochUtc: number;
  cautiousMetrics: { sunPct: number; darknessHrs: number };
  /** Darkness has no optimistic value in the delay series; null means "not computed here". */
  optimisticMetrics: { sunPct: number; darknessHrs: number | null };
  /** Further start days, after this one, that are still Confirmed. */
  slipBufferDays: number;
  /** 0 to 1: how far inside both limits the cautious values sit. */
  slack: number;
  outcome: 'Confirmed';
  /** Earth line of sight for this start, when it was checked. */
  earthPct: Pair | null;
}
export type EarthCheck = (startMs: number) => Pair | null | undefined;

function slackOf(l: WindowLimits, sunC: number, darkHrs: number): number {
  const sun = l.minSunPct >= 100 ? 1 : (sunC - l.minSunPct) / (100 - l.minSunPct);
  const dark = l.maxDarknessHrs <= 0 ? (darkHrs <= 0 ? 1 : 0) : (l.maxDarknessHrs - darkHrs) / l.maxDarknessHrs;
  return Math.max(0, Math.min(1, Math.min(sun, dark)));
}

/**
 * Contiguous runs of Confirmed start days; in each run the day with the most cautious slack is the pick, and
 * its slip buffer is the number of Confirmed days after it. Runs are ranked by slack, then by length.
 * `earth` (optional) screens the candidates for line of sight to Earth: a null/undefined answer keeps the
 * candidate (not yet checked); an answer below the limit drops it.
 */
export function findTopLaunchWindows(series: DelayPoint[], req: WindowLimits & { minEarthPct?: number; comms?: CommsMode }, topN = 3, earth?: EarthCheck, earthSeries?: DelayPoint[]): RankedLaunchWindow[] {
  const days = series.map((p, i) => ({ p, ...classifyDayFull(req, p, earthSeries?.[i]) }));
  const runs: Array<{ rep: number; end: number; len: number; slack: number }> = [];
  for (let i = 0; i < days.length; ) {
    if (days[i].cls !== 'Confirmed') { i++; continue; }
    let j = i, rep = i, best = -1;
    while (j < days.length && days[j].cls === 'Confirmed') {
      const sl = slackOf(req, days[j].sunC, days[j].darkHrs);
      if (sl > best) { best = sl; rep = j; }
      j++;
    }
    runs.push({ rep, end: j - 1, len: j - i, slack: best });
    i = j;
  }
  runs.sort((a, b) => b.slack - a.slack || b.len - a.len);
  const needEarth = earth && req.comms !== 'relay' && (req.minEarthPct ?? 0) > 0;
  const out: RankedLaunchWindow[] = [];
  for (const r of runs) {
    const d = days[r.rep];
    const e = earthSeries?.[r.rep] ? earthDayPct(earthSeries[r.rep]) : needEarth ? earth(d.p.startMs) ?? null : null;
    if (needEarth && e && e.cautious < (req.minEarthPct ?? 0)) continue;
    out.push({
      startEpochUtc: d.p.startMs, cautiousMetrics: { sunPct: d.sunC, darknessHrs: d.darkHrs }, optimisticMetrics: { sunPct: d.sunO, darknessHrs: null },
      slipBufferDays: r.end - r.rep, slack: r.slack, outcome: 'Confirmed', earthPct: e,
    });
    if (out.length === topN) break;
  }
  return out;
}

// ---- operations schedule -----------------------------------------------------------------------------

export type OpsState = 'nominal' | 'autonomous' | 'battery' | 'hibernation';
export const OPS_LABEL: Record<OpsState, string> = {
  nominal: 'Nominal ops and live telemetry',
  autonomous: 'Autonomous charge and local ops',
  battery: 'Battery-only telemetry pass',
  hibernation: 'Hibernation and thermal survival',
};
export const OPS_CONDITION: Record<OpsState, string> = {
  nominal: 'Both Sun and Earth visible',
  autonomous: 'Sun above terrain horizon, line of sight to Earth blocked',
  battery: 'Line of sight to Earth, Sun below terrain horizon',
  hibernation: 'Sun below terrain horizon and line of sight to Earth blocked',
};
export interface OpsSegment { startMs: number; endMs: number; state: OpsState }
export interface OpsEvent { startMs: number; endMs: number; durationHrs: number }
export interface OpsScheduleSummary {
  segments: OpsSegment[];
  stateDurationsHours: Record<OpsState, number>;
  longestDarknessEvent: (OpsEvent & { marginHrs: number }) | null;
  longestEarthBlackoutEvent: OpsEvent | null;
  thermalLimitExceeded: boolean;
}

/** Cautious reading: only `clear` counts as available; marginal (near the horizon) does not. */
export function buildOpsSchedule(sun: Interval[], earth: Interval[], windowStartMs: number, windowEndMs: number, maxDarknessHours: number): OpsScheduleSummary {
  const clear = (ivs: Interval[]) => ivs.filter((i) => i.state === 'clear' && i.endMs > windowStartMs && i.startMs < windowEndMs).sort((a, b) => a.startMs - b.startMs);
  const cs = clear(sun), ce = clear(earth);
  const cuts = new Set<number>([windowStartMs, windowEndMs]);
  for (const i of [...cs, ...ce]) for (const t of [i.startMs, i.endMs]) if (t > windowStartMs && t < windowEndMs) cuts.add(t);
  const ts = [...cuts].sort((a, b) => a - b);
  const inside = (ivs: Interval[], t: number) => ivs.some((i) => i.startMs <= t && t < i.endMs);
  const segments: OpsSegment[] = [];
  for (let k = 0; k + 1 < ts.length; k++) {
    const mid = (ts[k] + ts[k + 1]) / 2;
    const su = inside(cs, mid), ea = inside(ce, mid);
    const state: OpsState = su && ea ? 'nominal' : su ? 'autonomous' : ea ? 'battery' : 'hibernation';
    const last = segments[segments.length - 1];
    if (last && last.state === state) last.endMs = ts[k + 1];
    else segments.push({ startMs: ts[k], endMs: ts[k + 1], state });
  }
  const stateDurationsHours: Record<OpsState, number> = { nominal: 0, autonomous: 0, battery: 0, hibernation: 0 };
  for (const g of segments) stateDurationsHours[g.state] += (g.endMs - g.startMs) / HOUR_MS;
  // A streak is consecutive segments that all lack the Sun (darkness) or all lack Earth (blackout).
  const longest = (lacks: (s: OpsState) => boolean): OpsEvent | null => {
    let best: OpsEvent | null = null, cur: { startMs: number; endMs: number } | null = null;
    const close = () => {
      if (cur && (!best || cur.endMs - cur.startMs > best.endMs - best.startMs)) best = { ...cur, durationHrs: (cur.endMs - cur.startMs) / HOUR_MS };
      cur = null;
    };
    for (const g of segments) {
      if (lacks(g.state)) cur = cur ? { startMs: cur.startMs, endMs: g.endMs } : { startMs: g.startMs, endMs: g.endMs };
      else close();
    }
    close();
    return best;
  };
  const dark = longest((s) => s === 'battery' || s === 'hibernation');
  const blackout = longest((s) => s === 'autonomous' || s === 'hibernation');
  return {
    segments, stateDurationsHours,
    longestDarknessEvent: dark ? { ...dark, marginHrs: maxDarknessHours - dark.durationHrs } : null,
    longestEarthBlackoutEvent: blackout,
    thermalLimitExceeded: dark ? dark.durationHrs > maxDarknessHours : false,
  };
}

// ---- time display ------------------------------------------------------------------------------------

export type Zone = 'utc' | 'colombo';
export function formatTime(ms: number, zone: Zone = 'utc'): string {
  const d = new Date(ms + (zone === 'colombo' ? 5.5 * HOUR_MS : 0));
  const iso = d.toISOString();
  return `${iso.slice(0, 10)} ${iso.slice(11, 16)} ${zone === 'colombo' ? 'UTC+5:30' : 'UTC'}`;
}
export const formatDate = (ms: number, zone: Zone = 'utc'): string => formatTime(ms, zone).slice(0, 10);

// ---- brief -------------------------------------------------------------------------------------------

export interface MissionPlanState {
  req: PlannerState;
  site: { name: string; latDeg: number; lonDegEast: number; tier: Tier; tierLabel: string };
  windowStartMs: number;
  windowEndMs: number;
  slipBufferDays: number | null;
  reading: Reading;
}

const f1 = (v: number) => (Math.round(v * 10) / 10).toString();
export const GEOMETRIC_WARNING = 'Flat-horizon estimate: hills and crater rims are ignored for this site, so it can look more favourable than it is.';

/** Markdown brief. Cautious values first. Each value says where it comes from. */
export function formatMissionBrief(p: MissionPlanState, schedule: OpsScheduleSummary, permalinkUrl: string): string {
  const { req, reading: r } = p;
  const L: string[] = [];
  L.push(`# Mission brief: ${p.site.name}`, '');
  L.push(`- Site: ${p.site.name} (${f1(p.site.latDeg)} deg latitude, ${f1(p.site.lonDegEast)} deg east longitude). Fidelity: ${p.site.tierLabel}.`);
  if (p.site.tier === 'geometric') L.push(`- Warning: ${GEOMETRIC_WARNING}`);
  L.push(`- Window: ${formatTime(p.windowStartMs)} to ${formatTime(p.windowEndMs)} (${req.durationDays} days).`);
  L.push(`- Launch-slip buffer: ${p.slipBufferDays === null ? 'not computed' : `+${p.slipBufferDays} d`}.`, '');
  L.push('## Hardware limits (assumption)', '');
  L.push(`- Energy: Sun above terrain horizon at least ${req.minSunPct}%.`);
  L.push(`- Thermal: longest continuous darkness at most ${req.maxDarknessHrs} h.`);
  L.push(`- Comms: line of sight to Earth at least ${req.minEarthPct}%${req.comms === 'relay' ? ' (not checked: lunar relay assumed)' : ''}.`);
  L.push(`- Solar mast: ${req.mastM} m (recorded; the horizon uses a 2 m lander).`);
  L.push(`- Architecture: ${req.comms === 'dte' ? 'Direct-to-Earth' : 'Lunar relay assumed (assumption)'}.`, '');
  L.push(`## Result: ${r.outcome}`, '');
  L.push('| Measure | Cautious | Optimistic | Source |', '|---|---|---|---|');
  L.push(`| Sun above terrain horizon | ${f1(r.sunPct.cautious)}% | ${f1(r.sunPct.optimistic)}% | derived |`);
  L.push(`| Line of sight to Earth | ${f1(r.earthPct.cautious)}% | ${f1(r.earthPct.optimistic)}% | derived |`);
  L.push(`| Both Sun and Earth visible | ${f1(r.bothPct.cautious)}% | ${f1(r.bothPct.optimistic)}% | derived |`);
  L.push(`| Longest darkness | ${f1(r.darknessHrs.cautious)} h | ${f1(r.darknessHrs.optimistic)} h | derived |`, '');
  L.push('## Critical events (cautious reading, UTC)', '');
  const d = schedule.longestDarknessEvent, e = schedule.longestEarthBlackoutEvent;
  L.push(d ? `- Longest darkness: ${formatTime(d.startMs)} to ${formatTime(d.endMs)}, ${f1(d.durationHrs)} h, margin ${f1(d.marginHrs)} h against the thermal limit${schedule.thermalLimitExceeded ? ' (limit exceeded)' : ''}.` : '- Longest darkness: none.');
  L.push(e ? `- Longest blackout of line of sight to Earth: ${formatTime(e.startMs)} to ${formatTime(e.endMs)}, ${f1(e.durationHrs)} h.` : '- Longest blackout of line of sight to Earth: none.', '');
  L.push('## Time in each state (hours)', '');
  for (const s of Object.keys(OPS_LABEL) as OpsState[]) L.push(`- ${OPS_LABEL[s]} (${OPS_CONDITION[s]}): ${f1(schedule.stateDurationsHours[s])} h`);
  L.push('', `Permalink: ${permalinkUrl}`, '');
  L.push('Sun above terrain horizon and line of sight to Earth are geometric results. They are not a power figure, a radio link or a landing-safety assessment.');
  return L.join('\n');
}

// ---- permalink codec ---------------------------------------------------------------------------------

const VEHICLES: Vehicle[] = ['robotic', 'crewed'];
const GOALS: Goal[] = ['science', 'resources', 'technology', 'outreach'];
const REGIONS: Region[] = ['any', 'south-pole', 'near-side', 'far-side'];
const PRIORITIES: Priority[] = ['power', 'comms', 'balanced'];
const PRESET_IDS = PRESETS.map((x) => x.id);

/** Compact `key.value` list joined with `~`. Site ids never contain `~` or a leading dot. */
export function encodePlan(s: PlannerState): string {
  const kv: Array<[string, string | number]> = [
    ['v', s.vehicle], ['g', s.goal], ['r', s.region], ['f', s.includeFlat ? 1 : 0], ['pr', s.priority], ['p', s.presetId],
    ['su', s.minSunPct], ['dk', s.maxDarknessHrs], ['ea', s.minEarthPct], ['d', s.durationDays], ['m', s.mastM], ['c', s.comms],
    ['t', new Date(s.startMs).toISOString().slice(0, 10)], ['tr', s.transitDays],
  ];
  if (s.siteId) kv.push(['s', s.siteId]);
  if (s.maxSlopeDeg !== null) kv.push(['sl', s.maxSlopeDeg]);
  if (s.windowStartMs !== null) kv.push(['w', Math.round(s.windowStartMs / 1000)]);
  return kv.map(([k, v]) => `${k}.${v}`).join('~');
}

/** Anything missing or out of range falls back to the default; nothing is guessed. */
export function decodePlan(text: string | null | undefined, fallbackStartMs: number): PlannerState | null {
  if (!text) return null;
  const m = new Map<string, string>();
  for (const part of text.split('~')) {
    const i = part.indexOf('.');
    if (i > 0) m.set(part.slice(0, i), part.slice(i + 1));
  }
  const d = defaultPlanner(fallbackStartMs);
  const oneOf = <T extends string>(k: string, list: readonly T[], dflt: T): T => (list.includes(m.get(k) as T) ? (m.get(k) as T) : dflt);
  const num = (k: string, lo: number, hi: number, dflt: number): number => {
    const v = Number(m.get(k));
    return m.has(k) && Number.isFinite(v) && v >= lo && v <= hi ? v : dflt;
  };
  const start = Date.parse(`${m.get('t') ?? ''}T00:00:00Z`);
  const slope = m.has('sl') ? num('sl', 0, 45, NaN) : NaN;
  const w = num('w', 0, 4_000_000_000, NaN);
  return {
    vehicle: oneOf('v', VEHICLES, d.vehicle), goal: oneOf('g', GOALS, d.goal), region: oneOf('r', REGIONS, d.region),
    includeFlat: m.get('f') !== '0', maxSlopeDeg: Number.isFinite(slope) ? slope : null, priority: oneOf('pr', PRIORITIES, d.priority),
    presetId: oneOf('p', PRESET_IDS, d.presetId), minSunPct: num('su', 0, 100, d.minSunPct), maxDarknessHrs: num('dk', 0, 240, d.maxDarknessHrs),
    minEarthPct: num('ea', 0, 100, d.minEarthPct), siteId: m.get('s') && /^[\w:.\-]+$/.test(m.get('s') as string) ? (m.get('s') as string) : null,
    durationDays: num('d', 1, 29.5, d.durationDays), mastM: num('m', 0, 20, d.mastM), comms: oneOf('c', ['dte', 'relay'] as const, d.comms),
    startMs: Number.isFinite(start) ? start : fallbackStartMs, windowStartMs: Number.isFinite(w) ? w * 1000 : null,
    transitDays: num('tr', 1, 10, d.transitDays),
  };
}
