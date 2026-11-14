import type { ReactNode } from 'react';
import './components.css';

export interface PanelProps {
  title: string;
  collapsed?: boolean;
  onToggle?: () => void;
  children: ReactNode;
}

/** Panel chrome only. Drag, z-order and bottom-sheet behaviour are T3.2. */
export function Panel({ title, collapsed = false, onToggle, children }: PanelProps) {
  return (
    <section className="cn-panel" data-collapsed={collapsed}>
      <header className="cn-panel__header">
        <h2 className="cn-panel__title">{title}</h2>
        {onToggle && (
          <button
            type="button"
            className="cn-panel__toggle"
            aria-expanded={!collapsed}
            aria-label={collapsed ? `Expand ${title}` : `Collapse ${title}`}
            onClick={onToggle}
          >
            {collapsed ? '+' : '–'}
          </button>
        )}
      </header>
      <div className="cn-panel__body">{children}</div>
    </section>
  );
}
