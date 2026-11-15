import type { BodyName, Scenario } from '../core/types';
import { requestFailure, type ScienceStore } from '../data/science';

/** Shared request failure presentation; never converts a failure into a scientific data gap. */
export function ScienceRetry({ science, scenario, bodies }: {
  science: Partial<Pick<ScienceStore, 'bodyState' | 'retry'>>;
  scenario: Scenario; bodies?: readonly BodyName[];
}) {
  const error = requestFailure(science, scenario, bodies);
  if (!error) return null;
  return <div role="alert"><p>Scientific calculation failed: {error}</p>
    {science.retry && <button type="button" className="ws-btn" onClick={() => science.retry?.(scenario)}>Retry calculation</button>}
  </div>;
}
