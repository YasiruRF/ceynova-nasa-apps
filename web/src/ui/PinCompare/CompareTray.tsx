import type { Site } from '../../core/types';
import './PinCompare.css';

export interface CompareTrayProps {
  /** The pins picked so far, in order. */
  sites: Site[];
  max: number;
  /** True while pin-pick mode is active so clicking pins on the Moon toggles them directly. */
  picking?: boolean;
  onDonePicking?: () => void;
  onOpen: () => void;
  onRemove: (id: string) => void;
  onClear: () => void;
}

/** The pins picked for comparing, with the button that opens the comparison window (needs two or more). */
export function CompareTray({ sites, max, picking = false, onDonePicking, onOpen, onRemove, onClear }: CompareTrayProps) {
  if (sites.length === 0 && !picking) return null;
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
        {sites.length < 2 ? 'Pick 2+ pins' : `Compare ${sites.length} pins`}
      </button>
      {sites.length > 0 && <button type="button" className="pc-tray__clear" onClick={onClear}>Clear</button>}
      {picking && onDonePicking && <button type="button" className="pc-tray__clear" onClick={onDonePicking}>Done</button>}
      <p className="pc-tray__hint">
        {picking ? 'Click any pin on the Moon to add or remove it.' : 'Click "Compare pins" below, Ctrl/⌘-click a pin, or use "Add to compare" on its card.'}
      </p>
    </div>
  );
}
