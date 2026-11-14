import type { ReactNode } from 'react';
import './components.css';

export function Hud({ children }: { children: ReactNode }) {
  return <span className="cn-hud">{children}</span>;
}
