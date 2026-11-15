import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { WorkspaceBinding } from '../Workspace/workspace';

/** Which primary experience the open panel belongs to. */
export type Shell = 'explore' | 'evaluate' | 'compare';

export function shellOf(open: ReadonlySet<string>): Shell {
  if (open.has('compare')) return 'compare';
  for (const id of open) if (id !== 'learn' && id !== 'method') return 'evaluate';
  return 'explore';
}

interface Props {
  workspace: WorkspaceBinding;
  showTimeline: boolean;
  onToggleTimeline?: () => void;
  /** Only the hamburger, listing every panel (used by the site view). */
  menuOnly?: boolean;
  label?: string;
}

/** Panels that have their own tab, so they are not repeated in the menu. */
const OWN_TAB = new Set(['evaluate', 'compare', 'advisor', 'pagemain', 'summary']);
/** Specialist panels, listed in the menu only in Science mode. */
const SCIENCE_ONLY = new Set(['companion', 'power']);

/**
 * Primary navigation. On the Moon: EXPLORE | EVALUATE | COMPARE | PLAN. Plan opens the planner page, where it
 * becomes PLAN | EVALUATE | COMPARE beside a "back to Moon" button and the answer on the right. Everything
 * else is in the hamburger menu. It only drives the existing panels.
 */
export function ShellNav({ workspace, showTimeline, onToggleTimeline, menuOnly = false, label = 'More' }: Props) {
  const { open, toggle, detail, setDetail, panels, planPage, pageTab, setPageTab, enterPlan, exitPlan } = workspace;
  const btn = useRef<HTMLButtonElement>(null);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => {
    if (!menu) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setMenu(null);
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [menu]);
  const shell = shellOf(open);
  const go = (target: Shell | 'plan') => {
    if (target === 'plan') return enterPlan();
    if (target === shell) return;
    if (target === 'explore') return open.forEach((id) => toggle(id));
    const id = target === 'compare' ? 'compare' : 'evaluate';
    if (!open.has(id)) toggle(id);
  };
  const more = panels.filter((p) => (detail === 'science' || !SCIENCE_ONLY.has(p.id) || open.has(p.id)) && (menuOnly ? p.id !== 'pagemain' && p.id !== 'advisor' && p.id !== 'summary' : !OWN_TAB.has(p.id)));
  const tab = (label: string, current: boolean, onClick: () => void) => (
    <button type="button" className="mv-nav sn-tab" aria-current={current ? 'page' : undefined} onClick={onClick}>
      {label}
    </button>
  );
  const inPlan = planPage && !menuOnly;
  const chosen = (id: string) => (inPlan ? pageTab === id : open.has(id));
  const pick = (id: string) => (inPlan ? setPageTab(id) : toggle(id));

  return (
    <>
      {!menuOnly && (
      <div className="mv-header__group" role="group" aria-label="Experience">
        {planPage ? (
          <>
            <button type="button" className="mv-nav sn-tab sn-back" onClick={exitPlan}>
              Back to Moon
            </button>
            {tab('Plan', pageTab === 'plan', () => setPageTab('plan'))}
            {tab('Evaluate', pageTab === 'evaluate', () => setPageTab('evaluate'))}
            {tab('Compare', pageTab === 'compare', () => setPageTab('compare'))}
          </>
        ) : (
          <>
            {workspace.setScreen && tab('Guide', false, () => workspace.setScreen(workspace.screen ? workspace.screen : 'where'))}
            {tab('Explore', shell === 'explore', () => go('explore'))}
            {tab('Evaluate', shell === 'evaluate', () => go('evaluate'))}
            {tab('Compare', shell === 'compare', () => go('compare'))}
            {tab('Plan', false, () => go('plan'))}
          </>
        )}
      </div>
      )}
      <button
        ref={btn}
        type="button"
        className="mv-nav sn-burger"
        aria-haspopup="menu"
        aria-expanded={menu !== null}
        aria-label={`${label}: open any panel`}
        onClick={() => {
          const r = btn.current?.getBoundingClientRect();
          setMenu(menu ? null : { x: Math.max(12, Math.min(r?.left ?? 12, window.innerWidth - 212)), y: (r?.bottom ?? 60) + 8 });
        }}
      >
        <span className="sn-burger__bars" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        <span className="sn-burger__label">{label}</span>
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
              <button key={p.id} type="button" role="menuitem" className="mv-nav" aria-pressed={chosen(p.id) ? true : undefined} onClick={() => pick(p.id)}>
                {p.nav}
              </button>
            ))}
            <button type="button" role="menuitem" className="mv-nav" aria-pressed={detail === 'science'} onClick={() => setDetail(detail === 'science' ? 'simple' : 'science')}>
              Science mode
            </button>
          </div>,
          document.body,
        )}
    </>
  );
}
