import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { WorkspaceBinding } from '../Workspace/workspace';

/** Which primary experience the open panel belongs to. */
export type Shell = 'explore' | 'evaluate' | 'compare' | 'plan';


export function shellOf(open: ReadonlySet<string>): Shell {
  if (open.has('compare')) return 'compare';
  if (open.has('advisor') || open.has('planner')) return 'plan';
  for (const id of open) if (id !== 'learn' && id !== 'method') return 'evaluate';
  return 'explore';
}

interface Props {
  workspace: WorkspaceBinding;
  showTimeline: boolean;
  onToggleTimeline?: () => void;
}

/**
 * Primary navigation: EXPLORE | EVALUATE | COMPARE. Everything else lives in the "More" menu, so the
 * default screen shows three choices instead of a dozen. It only drives the existing panels.
 */
export function ShellNav({ workspace, showTimeline, onToggleTimeline }: Props) {
  const { open, toggle, panels } = workspace;
  const btn = useRef<HTMLButtonElement>(null);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => {
    if (!menu) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setMenu(null);
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [menu]);
  const shell = shellOf(open);
  const go = (target: Shell) => {
    if (target === shell) return;
    if (target === 'explore') return open.forEach((id) => toggle(id));
    if (target === 'plan') return workspace.onPlan();
    const id = target === 'compare' ? 'compare' : 'evaluate';
    if (!open.has(id)) toggle(id);
  };
  const more = panels.filter((p) => p.id !== 'compare' && p.id !== 'evaluate' && p.id !== 'advisor');
  const tab = (t: Shell, label: string) => (
    <button type="button" className="mv-nav sn-tab" aria-current={shell === t ? 'page' : undefined} onClick={() => go(t)}>
      {label}
    </button>
  );
  return (
    <>
      <div className="mv-header__group" role="group" aria-label="Experience">
        {tab('explore', 'Explore')}
        {tab('evaluate', 'Evaluate')}
        {tab('compare', 'Compare')}
        {tab('plan', 'Plan')}
      </div>
      <button
        ref={btn}
        type="button"
        className="mv-nav"
        aria-haspopup="menu"
        aria-expanded={menu !== null}
        onClick={() => {
          const r = btn.current?.getBoundingClientRect();
          setMenu(menu ? null : { x: Math.max(12, Math.min(r?.left ?? 12, window.innerWidth - 212)), y: (r?.bottom ?? 60) + 8 });
        }}
      >
        More
      </button>
      {menu &&
        createPortal(
          // Portal: the header blurs and scrolls, which would trap or clip a fixed child.
          <div className="sn-more__menu" role="menu" style={{ left: menu.x, top: menu.y }} onClick={() => setMenu(null)}>
            {onToggleTimeline && (
              <button type="button" role="menuitem" className="mv-nav" aria-pressed={showTimeline} onClick={onToggleTimeline}>
                Timeline
              </button>
            )}
            {more.map((p) => (
              <button
                key={p.id}
                type="button"
                role="menuitem"
                className="mv-nav"
                aria-pressed={open.has(p.id) ? true : undefined}
                onClick={() => toggle(p.id)}
              >
                {p.nav}
              </button>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}
