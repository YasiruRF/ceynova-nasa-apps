import type { ReactNode } from 'react';
import './components.css';

/** Red is reserved for these two components (Design_Language, Part07). */
export function Alert({ children }: { children: ReactNode }) {
  return (
    <div className="cn-alert" role="alert">
      {children}
    </div>
  );
}

export function TimeRemainingChip({ children }: { children: ReactNode }) {
  return <span className="cn-time-chip">{children}</span>;
}
