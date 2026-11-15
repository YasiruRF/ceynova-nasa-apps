import type { ReactNode } from 'react';
import { smoothly } from '../smooth';
import type { JourneyScreen, WorkspaceBinding } from '../Workspace/workspace';
import { setHighlight } from '../Timeline/highlight';
import '../workspace.css';
import './Journey.css';

type Spine = Array<{ id: JourneyScreen; label: string }>;
/** Pick route: you choose the site. */
const PICK: Spine = [
  { id: 'where', label: 'Where' },
  { id: 'date', label: 'When' },
  { id: 'answer', label: 'Answer' },
  { id: 'brief', label: 'Brief' },
];
/** Plan route: you set your limits and the planner ranks the sites. */
const PLAN: Spine = [
  { id: 'plan', label: 'Limits' },
  { id: 'advisor', label: 'Sites' },
  { id: 'psummary', label: 'Summary' },
  { id: 'brief', label: 'Brief' },
];
/** Which spine step each screen belongs to; side trips sit under Answer. */
const STEP_OF: Record<JourneyScreen, JourneyScreen> = {
  where: 'where', find: 'where', slip: 'where', learn: 'where', date: 'date', answer: 'answer', compare: 'answer', dates: 'answer',
  meaning: 'answer', calc: 'answer', brief: 'brief', plan: 'plan', advisor: 'advisor', psummary: 'psummary',
};
const TRIP_TITLE: Partial<Record<JourneyScreen, string>> = {
  compare: 'Compare', dates: 'Try other dates', meaning: 'What does this mean?', calc: 'How was this calculated?',
  find: 'Help me find a site', learn: 'Learn how the Moon works', slip: 'My date slipped',
};
const TITLE: Partial<Record<JourneyScreen, string>> = {
  where: 'Where do you want to land?', date: 'When, and for how long?', plan: 'What does your mission need?', advisor: 'Which site fits?',
};
const HELP: Partial<Record<JourneyScreen, string>> = {
  where: 'Pick a site yourself, or let us choose one from your mission limits.',
  date: 'The date you plan to land and how long you stay. Both have sensible defaults.',
  slip: 'Pick the site and your original landing date. Next you will see which other start dates still work.',
  plan: 'Set your limits and go through the four short steps. We rank the sites against them.',
  advisor: 'Sites ranked against your limits. Pick one to see the summary.',
};

/**
 * The guided path, one screen at a time, in two routes that end in the same kind of answer: you pick the
 * site (Where, When, Answer, Brief) or the planner picks it from your limits (Limits, Sites, Summary, Brief).
 * Side trips answer one follow-up and return. It only arranges existing panels; every number comes from them.
 */
export function Journey({ workspace, hasSite }: { workspace: WorkspaceBinding; hasSite: boolean }) {
  const { screen, setScreen, render, detail, setDetail, route, hasSummary } = workspace;
  if (!screen) return null;
  const go = (s: JourneyScreen | null) => smoothly(() => { setHighlight(null); setScreen(s); });
  const spine = route === 'plan' ? PLAN : PICK;
  const step = STEP_OF[screen];
  const stepIdx = spine.findIndex((s) => s.id === step);
  const isTrip = screen in TRIP_TITLE;
  const back = screen === 'find' || screen === 'learn' || screen === 'slip' ? 'where' : 'answer';
  const ready = route === 'plan' ? hasSummary : hasSite;

  let body: ReactNode;
  let footer: ReactNode = null;
  switch (screen) {
    case 'where':
      body = (
        <>
          <div className="jr-choice" role="group" aria-label="How to choose a site">
            <button type="button" className="jr-choice__b" onClick={() => go('plan')}>
              <strong>Choose one for me</strong>
              <span>Set your limits, we rank the sites.</span>
            </button>
          </div>
          <h3 className="jr-sub">Or pick a site yourself</h3>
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
    case 'plan':
      body = null; // the planner is mounted below, so its steps and numbers survive moving between screens
      footer = (
        <>
          <button type="button" className="jr-ghost" onClick={() => go('where')}>Pick a site myself</button>
          <button type="button" className="jr-primary" onClick={() => go('advisor')}>See ranked sites</button>
        </>
      );
      break;
    case 'advisor':
      body = render('advisor');
      footer = <button type="button" className="jr-primary" disabled={!hasSummary} onClick={() => go('psummary')}>Review the mission</button>;
      break;
    case 'psummary':
      body = render('summary');
      footer = <button type="button" className="jr-primary" disabled={!hasSummary} onClick={() => go('brief')}>Next: brief and link</button>;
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
          {spine.map((s, i) => (
            <li key={s.id}>
              <button
                type="button"
                className="jr-step"
                aria-current={s.id === step ? 'step' : undefined}
                data-done={i < stepIdx}
                disabled={i > 0 && s.id !== 'advisor' && s.id !== 'date' && !ready}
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
        {/* On the plan route the planner stays mounted (hidden off its own screen) so it keeps its step and keeps the summary current. */}
        {route === 'plan' && <div hidden={screen !== 'plan'}>{render('pagemain')}</div>}
      </div>
      {footer && <footer className="jr-foot">{footer}</footer>}
    </section>
  );
}
