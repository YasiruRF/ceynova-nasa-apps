import type { Goal, Priority, Region, Vehicle } from '../../core/planner';

export interface Opt<T> {
  value: T;
  label: string;
  hint: string;
}

/** Questions that set the context and the site filter (docs/Mission_Questionnaire.md). */
export const VEHICLE: Opt<Vehicle>[] = [
  { value: 'robotic', label: 'Robotic lander', hint: 'No crew on board.' },
  { value: 'crewed', label: 'Crewed mission', hint: 'Astronauts on the surface.' },
];
export const GOAL: Opt<Goal>[] = [
  { value: 'science', label: 'Science', hint: 'Study rocks, dust or the environment.' },
  { value: 'resources', label: 'Find resources', hint: 'Look for water ice near shadowed craters.' },
  { value: 'technology', label: 'Test technology', hint: 'Prove a system works on the Moon.' },
  { value: 'outreach', label: 'Education or outreach', hint: 'Inspire and teach.' },
];
export const REGION: Opt<Region>[] = [
  { value: 'any', label: 'Anywhere', hint: 'Compare every site we have.' },
  { value: 'south-pole', label: 'South pole', hint: 'Long light, possible ice. Earth can be hidden.' },
  { value: 'near-side', label: 'Near side', hint: 'Faces Earth, so contact is easy.' },
  { value: 'far-side', label: 'Far side', hint: 'Never sees Earth. Needs a relay.' },
];
export const PRIORITY: Opt<Priority>[] = [
  { value: 'power', label: 'Sunlight', hint: 'Sun above terrain horizon comes first.' },
  { value: 'comms', label: 'Contact with Earth', hint: 'Line of sight to Earth comes first.' },
  { value: 'balanced', label: 'Balance', hint: 'Both matter equally.' },
];

export const labelOf = <T,>(opts: Opt<T>[], v: T): string => opts.find((o) => o.value === v)?.label ?? String(v);

export const WHY = {
  vehicle: 'Crewed stays need steady light and contact.',
  goal: 'Resource hunting needs shadowed-crater data, which this tool cannot score yet. It is listed as not checked.',
  region: 'Poles have long light but limited Earth view. The near side sees Earth easily.',
  flat: 'Some sites have no terrain data. We treat the ground as flat there, which can flatter the result.',
  slope: 'Steep ground is dangerous. NASA quotes 8 to 10 degrees for Artemis. We cannot check this yet.',
  priority: 'When two sites are close, this decides which one comes first.',
} as const;
