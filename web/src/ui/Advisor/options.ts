import type { Answers, Goal, Power, Priority, Region, Silence, Vehicle } from '../../core/missionAdvisor';

export interface Opt<T> {
  value: T;
  label: string;
  hint: string;
}

export const VEHICLE: Opt<Vehicle>[] = [
  { value: 'robotic', label: 'Robotic lander', hint: 'No crew on board. Often solar powered.' },
  { value: 'crewed', label: 'Crewed mission', hint: 'Astronauts on the surface. Needs steady light and contact.' },
];
export const GOAL: Opt<Goal>[] = [
  { value: 'science', label: 'Science', hint: 'Study the rocks, dust or environment.' },
  { value: 'resources', label: 'Find resources', hint: 'Look for water ice near shadowed craters.' },
  { value: 'technology', label: 'Test technology', hint: 'Prove a new system works on the Moon.' },
  { value: 'outreach', label: 'Education or outreach', hint: 'Inspire and teach.' },
];
export const FLEX: Opt<'0' | '14' | '30'>[] = [
  { value: '0', label: 'Fixed date', hint: 'Only this date.' },
  { value: '14', label: 'Within 2 weeks', hint: 'We try five dates and keep the best.' },
  { value: '30', label: 'Within a month', hint: 'We try five dates and keep the best.' },
];
export const STAY: Array<{ days: number; label: string; hint: string }> = [
  { days: 3, label: '3 days', hint: 'A short stay.' },
  { days: 6.5, label: '6.5 days', hint: 'About the stay planned for Artemis III.' },
  { days: 14, label: '14 days', hint: 'About one lunar daytime.' },
  { days: 29.5, label: '29.5 days', hint: 'A full day and night cycle.' },
];
export const POWER: Opt<Power>[] = [
  { value: 'solar', label: 'Solar only', hint: 'It stops when the Sun is gone. Needs light the whole time.' },
  { value: 'small-battery', label: 'Small battery', hint: 'Rides out about 12 hours of darkness.' },
  { value: 'big-battery', label: 'Large battery or heaters', hint: 'Rides out about 3 days of darkness.' },
  { value: 'night', label: 'Survives the lunar night', hint: 'Nuclear heat or similar. Darkness is not a limit.' },
];
export const SILENCE: Opt<Silence>[] = [
  { value: 'never', label: 'Never', hint: 'Always in contact with Earth.' },
  { value: '6h', label: 'Up to 6 hours', hint: 'Short gaps are fine.' },
  { value: '1d', label: 'Up to a day', hint: 'Check in daily.' },
  { value: '3d', label: 'Up to 3 days', hint: 'It can work on its own for a while.' },
  { value: 'any', label: 'No limit', hint: 'A relay satellite or store-and-send plan covers it.' },
];
export const REGION: Opt<Region>[] = [
  { value: 'any', label: 'Anywhere', hint: 'Compare every site we have.' },
  { value: 'south-pole', label: 'South pole', hint: 'Long light, possible ice. Earth can be hidden.' },
  { value: 'near-side', label: 'Near side', hint: 'Faces Earth, so contact is easy.' },
  { value: 'far-side', label: 'Far side', hint: 'Never sees Earth. Needs a relay.' },
];
export const PRIORITY: Opt<Priority>[] = [
  { value: 'power', label: 'Sunlight', hint: 'Power comes first.' },
  { value: 'comms', label: 'Contact with Earth', hint: 'Talking to Earth comes first.' },
  { value: 'balanced', label: 'Balance', hint: 'Both matter equally.' },
];

export const labelOf = <T,>(opts: Opt<T>[], v: T): string => opts.find((o) => o.value === v)?.label ?? String(v);

export const WHY = {
  vehicle: 'Crewed stays are short and need steady light and contact.',
  goal: 'Resource hunting cares about shadowed craters, which this tool cannot score yet. We will tell you so.',
  date: 'The date decides where the Sun is. Planners pick the site after the date is fixed.',
  flex: 'Lighting changes day by day, so a few extra days can change the answer.',
  stay: 'The longer you stay, the more likely you meet darkness.',
  power: 'Most landers cannot survive the lunar night, which lasts about two weeks.',
  silence: 'Direct contact needs Earth above the horizon, and hills can hide it.',
  region: 'Poles have long light but limited Earth view. The near side sees Earth easily.',
  flat: 'Some sites have no terrain data. We treat the ground as flat there, which can flatter the result.',
  slope: 'Steep ground is dangerous. NASA quotes 8 to 10 degrees for Artemis. We cannot check this yet.',
  priority: 'When two sites are close, this decides which one comes first.',
} as const;

export function summarize(a: Answers): string {
  const flex = a.flexDays ? `, flexible by ${a.flexDays} days` : '';
  return `${labelOf(VEHICLE, a.vehicle)}, ${a.stayDays}-day stay from ${new Date(a.startMs).toISOString().slice(0, 10)}${flex}. Power: ${labelOf(POWER, a.power).toLowerCase()}. Silence from Earth: ${labelOf(SILENCE, a.silence).toLowerCase()}. Region: ${labelOf(REGION, a.region).toLowerCase()}.`;
}
