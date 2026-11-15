import { createContext, useContext } from 'react';
import { EXPLAINERS, explainerById, type ExplainerId } from '../../content/explainers';
import type { ClockStore } from '../../core/clock';
import type { Sky } from '../../core/types';
import { useClock } from '../useClock';
import { HelpChip } from '../components';
import '../workspace.css';

/** How a help chip opens the Learn panel at one explainer. Null outside the workspace: chips then hide. */
export const LearnContext = createContext<((id: ExplainerId) => void) | null>(null);

/** The small "?" chip beside an explained item (T5.3). Opens the Learn panel at that explainer. */
export function Help({ id }: { id: ExplainerId }) {
  const open = useContext(LearnContext);
  if (!open) return null;
  return <HelpChip label={`Explain: ${explainerById(id).title}`} onClick={() => open(id)} />;
}

export interface LearnProps {
  /** The explainer a help chip asked for; it starts open. */
  openId: ExplainerId | null;
  clock: ClockStore;
  /** Sky position of each body at a time for the selected site; null when no site is selected. */
  sunSkyAt: ((tMs: number) => Sky | null) | null;
  earthSkyAt: ((tMs: number) => Sky | null) | null;
  marginDeg?: number;
  tierLabel?: string;
}

/**
 * Learn drawer (T5.3): all six explainers, one open at a time. Native <details> elements, so it
 * works with keyboard, touch and screen readers without script, and never covers the scrubber
 * because it lives in the same panel manager as every other panel.
 */
export function Learn({ clock, openId, sunSkyAt, earthSkyAt, marginDeg, tierLabel }: LearnProps) {
  const { tMs } = useClock(clock);
  // Live values quoted inside the explainers; absent when no site is selected or no ephemeris is loaded.
  const state = { sunElDeg: sunSkyAt?.(tMs)?.elDeg, earthElDeg: earthSkyAt?.(tMs)?.elDeg, marginDeg, tierLabel };
  return (
    <div className="ws-stack">
      <p className="ws-summary">Short notes on what the numbers mean. Values marked "right now" follow the clock.</p>
      {EXPLAINERS.map((e) => (
        <details key={`${e.id}-${openId === e.id}`} name="learn" open={openId === e.id} className="ws-note">
          <summary className="ws-h" style={{ cursor: 'pointer' }}>{e.title}</summary>
          <p className="ws-p">{e.body(state)}</p>
        </details>
      ))}
    </div>
  );
}
