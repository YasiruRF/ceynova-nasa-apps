import type { ReactNode } from 'react';
import './components.css';

export function Chip({ children, onClick }: { children: ReactNode; onClick?: () => void }) {
  return onClick ? (
    <button type="button" className="cn-chip" onClick={onClick}>
      {children}
    </button>
  ) : (
    <span className="cn-chip">{children}</span>
  );
}

/** The small "?" chip that opens a contextual note. */
export function HelpChip({ label, onClick }: { label: string; onClick?: () => void }) {
  return (
    <button type="button" className="cn-chip cn-chip--help" aria-label={label} onClick={onClick}>
      ?
    </button>
  );
}
