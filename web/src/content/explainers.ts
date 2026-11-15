/**
 * The six explainers (T5.2, Part 7). Each is at most about 60 words, starts with a plain
 * sentence before any technical term, and where useful is filled with the current state.
 * Fixed vocabulary only (CONTRACTS section 10): the forbidden words never appear here.
 */

export type ExplainerId = 'low-sun' | 'libration' | 'horizon-profile' | 'states' | 'line-of-sight' | 'small-shifts';

/** Live values an explainer may quote. Every field is optional: with none, the text stays general. */
export interface ExplainerState {
  sunElDeg?: number;
  earthElDeg?: number;
  marginDeg?: number;
  /** "Terrain-aware · 20 m" and so on. */
  tierLabel?: string;
}

export interface Explainer {
  id: ExplainerId;
  title: string;
  body: (s?: ExplainerState) => string;
}

const deg = (v: number) => `${v >= 0 ? '' : '−'}${Math.abs(v).toFixed(1)}°`;

export const EXPLAINERS: readonly Explainer[] = [
  {
    id: 'low-sun',
    title: 'Why the Sun stays so low at the south pole',
    body: (s) =>
      `At the Moon's poles the Sun never climbs high: it circles close to the horizon all month. The Moon's spin axis is tilted only about 1.5° from upright, so there are almost no seasons to lift it.${
        s?.sunElDeg === undefined ? '' : ` Right now the Sun's centre is ${deg(s.sunElDeg)} from the local horizontal here.`
      } A low hill can therefore hide it.`,
  },
  {
    id: 'libration',
    title: 'What libration is, and why Earth appears to wobble',
    body: (s) =>
      `From the Moon, Earth hangs in nearly the same place in the sky, but not exactly. The Moon's orbit is tilted and not a perfect circle, so Earth slowly traces a small loop each month. This is called libration.${
        s?.earthElDeg === undefined ? '' : ` Right now Earth's centre is ${deg(s.earthElDeg)} from the local horizontal here.`
      } Near the poles that loop can dip behind terrain.`,
  },
  {
    id: 'horizon-profile',
    title: 'What the horizon profile is, and why terrain matters',
    body: (s) =>
      `Hills and crater rims raise the real horizon above a flat line. For each compass direction we measure how high the terrain reaches, from NASA elevation data; that list of 720 angles is the horizon profile.${
        s?.tierLabel ? ` This site is ${s.tierLabel}.` : ''
      } A geometric site has no terrain data, so its horizon is flat and labelled as such.`,
  },
  {
    id: 'states',
    title: 'What clear, marginal and blocked mean',
    body: (s) =>
      `Each body is either clearly above the horizon, clearly below it, or too close to call. Clear means its upper edge is above the horizon by more than a margin; blocked means below by more than the margin; marginal is in between.${
        s?.marginDeg === undefined ? '' : ` The margin here is ${s.marginDeg}°, an assumption.`
      } Cautious numbers count clear time only.`,
  },
  {
    id: 'line-of-sight',
    title: 'Why line of sight to Earth is not a radio link',
    body: () =>
      'Seeing Earth above the horizon only means nothing solid is in the way. A working link also needs an antenna pointed correctly, enough transmitter strength, and a ground station on the side of Earth facing the Moon at that moment. This app reports the geometry only: line of sight to Earth.',
  },
  {
    id: 'small-shifts',
    title: 'Why a small shift in site or date can change everything',
    body: () =>
      'Because the Sun grazes the polar horizon, a ridge a fraction of a degree high decides between light and darkness. Two points a few kilometres apart near Shackleton crater see different skylines, and a start date a week later meets a different Sun direction. Use Compare to see exactly what changes.',
  },
];

export const explainerById = (id: ExplainerId): Explainer => EXPLAINERS.find((e) => e.id === id)!;
