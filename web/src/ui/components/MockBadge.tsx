import './components.css';
import { MOCK_LABEL, MOCK_NOTE } from '../../mock';

/**
 * Shown on every panel that displays numbers from the mock science layer
 * (T3.0), so a placeholder is never read as NASA data. Remove with the layer.
 */
export function MockBadge() {
  return (
    <span className="cn-tag cn-tag--mock" title={MOCK_NOTE} role="note" aria-label={`${MOCK_LABEL}. ${MOCK_NOTE}`}>
      {MOCK_LABEL}
    </span>
  );
}
