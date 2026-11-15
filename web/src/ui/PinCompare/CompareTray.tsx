import type { Site } from '../../core/types';
import './PinCompare.css';

export interface CompareTrayProps {
  /** The pins picked so far, in order. */
  sites: Site[];
  max: number;
  onOpen: () => void;
  onRemove: (id: string) => void;
  onClear: () => void;
}

/** The pins picked for comparing, with the button that opens the comparison window (needs two or more). */
export function CompareTray({ sites, max, onOpen, onRemove, onClear }: CompareTrayProps) {
  if (sites.length === 0) return null;
  return (
    <div className="pc-tray" role="region" aria-label="Pins to compare">
      <span className="pc-tray__label">Compare ({sites.length}/{max})</span>
      {sites.map((s) => (
        <span key={s.id} className="pc-tray__chip">
          {s.name}
          <button type="button" aria-label={`Remove ${s.name} from the comparison`} onClick={() => onRemove(s.id)}>×</button>
        </span>
      ))}
      <button type="button" className="pc-tray__go" disabled={sites.length < 2} onClick={onOpen}>
        {sites.length < 2 ? 'Pick one more pin' : `Compare ${sites.length} pins`}
      </button>
      <button type="button" className="pc-tray__clear" onClick={onClear}>Clear</button>
      <p className="pc-tray__hint">Ctrl or ⌘ click a pin, or use "Add to compare" on its card.</p>
    </div>
  );
}
