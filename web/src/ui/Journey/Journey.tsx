import type { ReactNode } from 'react';
import { smoothly } from '../smooth';
import type { JourneyScreen, WorkspaceBinding } from '../Workspace/workspace';
import { setHighlight } from '../Timeline/highlight';
import '../workspace.css';
import './Journey.css';

const SPINE: Array<{ id: JourneyScreen; label: string }> = [
  { id: 'where', label: 'Where' },
  { id: 'date', label: 'When' },
  { id: 'answer', label: 'Answer' },
  { id: 'brief', label: 'Brief' },
];
/** Which spine step each screen belongs to; side trips sit under Answer. */
const STEP_OF: Record<JourneyScreen, JourneyScreen> = {
  where: 'where', find: 'where', slip: 'where', learn: 'where', date: 'date', answer: 'answer', compare: 'answer', dates: 'answer',
  meaning: 'answer', calc: 'answer', brief: 'brief',
};
const TRIP_TITLE: Partial<Record<JourneyScreen, string>> = {
  compare: 'Compare', dates: 'Try other dates', meaning: 'What does this mean?', calc: 'How was this calculated?',
  find: 'Help me find a site', learn: 'Learn how the Moon works', slip: 'My date slipped',
};
const TITLE: Partial<Record<JourneyScreen, string>> = { where: 'Where do you want to land?', date: 'When, and for how long?' };
const HELP: Partial<Record<JourneyScreen, string>> = {
  where: 'Pick a site from the list or click a pin on the Moon. The first one is an example, so you can just press Next.',
  date: 'The date you plan to land and how long you stay. Both have sensible defaults.',
  slip: 'Pick the site and your original landing date. Next you will see which other start dates still work.',
};

/**
 * The guided path, one screen at a time (Landing, Where, When, Answer, Brief). Side trips answer one
 * follow-up and return to the Answer. It only arranges the existing panels; every number comes from them.
 */
export function Journey({ workspace, hasSite }: { workspace: WorkspaceBinding; hasSite: boolean }) {
  const { screen, setScreen, render, detail, setDetail } = workspace;
  if (!screen) return null;
  const go = (s: JourneyScreen | null) => smoothly(() => { setHighlight(null); setScreen(s); });
  const step = STEP_OF[screen];
  const stepIdx = SPINE.findIndex((s) => s.id === step);
  const isTrip = screen in TRIP_TITLE;
  const back = screen === 'find' || screen === 'learn' || screen === 'slip' ? 'where' : 'answer';

  let body: ReactNode;
  let footer: ReactNode = null;
  switch (screen) {
    case 'where':
      body = (
        <>
          {render('sites')}
          <div className="jr-links">
            <button type="button" className="jr-link" onClick={() => go('find')}>Help me find a site</button>
            <button type="button" className="jr-link" onClick={() => go('learn')}>Learn how the Moon works</button>
          </div>
        </>
      );
      footer = <button type="button" className="jr-primary" disabled={!hasSite} onClick={() => go('date')}>{hasSite ? 'Next: choose a date' : 'Choose a site to continue'}</button>;
      break;
    case 'date':
      body = <>{render('date')}{render('lander')}</>;
      footer = (
        <>
          <button type="button" className="jr-ghost" onClick={() => go('where')}>Back</button>
          <button type="button" className="jr-primary" onClick={() => go('answer')}>See the answer</button>
        </>
      );
      break;
    case 'slip':
      body = <>{render('sites')}{render('date')}</>;
      footer = <button type="button" className="jr-primary" disabled={!hasSite} onClick={() => go('dates')}>Show other dates</button>;
      break;
    case 'answer': body = render('evaluate'); break;
    case 'brief': body = render('brief'); break;
    case 'compare': body = render('compare'); break;
    case 'dates': body = render('dates'); break;
    case 'meaning': body = render('learn'); break;
    case 'calc': body = render('method'); break;
    case 'find': body = render('find'); break;
    case 'learn': body = render('learn'); break;
  }

  return (
    <section className="jr" aria-label="Guided path" data-screen={screen} data-detail={detail}>
      <header className="jr-top">
        <ol className="jr-steps" aria-label="Steps">
          {SPINE.map((s, i) => (
            <li key={s.id}>
              <button
                type="button"
                className="jr-step"
                aria-current={s.id === step ? 'step' : undefined}
                data-done={i < stepIdx}
                disabled={(s.id === 'answer' || s.id === 'brief') && !hasSite}
                onClick={() => go(s.id)}
              >
                <span className="jr-step__n">{i + 1}</span>{s.label}
              </button>
            </li>
          ))}
        </ol>
        <div className="jr-tools">
          <div role="group" aria-label="Level of detail" className="jr-seg">
            {(['simple', 'science'] as const).map((d) => (
              <button key={d} type="button" aria-pressed={detail === d} onClick={() => smoothly(() => setDetail(d))}>{d === 'simple' ? 'Simple' : 'Science'}</button>
            ))}
          </div>
          <button type="button" className="jr-ghost" onClick={() => go(null)}>Explore the Moon</button>
        </div>
      </header>

      <div className="jr-body">
        {isTrip && (
          <div className="jr-trip">
            <button type="button" className="jr-back" onClick={() => go(back)}>{back === 'where' ? 'Back' : 'Back to answer'}</button>
            <h2 className="jr-h">{TRIP_TITLE[screen]}</h2>
          </div>
        )}
        {TITLE[screen] && <h2 className="jr-h">{TITLE[screen]}</h2>}
        {HELP[screen] && <p className="jr-help">{HELP[screen]}</p>}
        {body}
      </div>
      {footer && <footer className="jr-foot">{footer}</footer>}
    </section>
  );
}
