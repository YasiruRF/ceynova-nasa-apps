import './components.css';
const MOCK_LABEL = 'Mock data';
const MOCK_NOTE = 'Placeholder numbers for layout only. Not computed from NASA data.';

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
