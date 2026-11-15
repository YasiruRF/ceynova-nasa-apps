import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { DEFAULT_ANSWERS, type Answers } from '../../core/missionAdvisor';
import { FLEX, GOAL, POWER, PRIORITY, REGION, SILENCE, STAY, VEHICLE, WHY, summarize, type Opt } from './options';
import { RegionSketch, StayBar } from './graphics';
import './AdvisorForm.css';

const STEPS = ['Mission', 'Timing', 'Spacecraft', 'Where', 'Priorities'] as const;

function Choice<T extends string>({ legend, why, options, value, onChange }: { legend: string; why: string; options: Opt<T>[]; value: T; onChange: (v: T) => void }) {
  const name = useId();
  return (
    <fieldset className="af-q">
      <legend className="af-q__legend">{legend}</legend>
      <p className="af-q__why">{why}</p>
      <div className="af-options">
        {options.map((o) => (
          <label key={o.value} className="af-opt">
            <input type="radio" name={name} value={o.value} checked={o.value === value} onChange={() => onChange(o.value)} />
            <span className="af-opt__body">
              <span className="af-opt__label">{o.label}</span>
              <span className="af-opt__hint">{o.hint}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export interface AdvisorFormProps {
  initial: Answers | null;
  /** Start of the app's current window, used as the default earliest date. */
  defaultStartMs: number;
  onSubmit: (a: Answers) => void;
  onClose: () => void;
}

/**
 * Mission questionnaire (docs/Mission_Questionnaire.md): five short steps. Every question says why it is
 * asked. Answers the tool cannot score yet are still collected and reported as "not checked".
 */
export function AdvisorForm({ initial, defaultStartMs, onSubmit, onClose }: AdvisorFormProps) {
  const [a, setA] = useState<Answers>(() => initial ?? DEFAULT_ANSWERS(defaultStartMs));
  const [step, setStep] = useState(0);
  const set = (patch: Partial<Answers>) => setA((cur) => ({ ...cur, ...patch }));
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    root.current?.querySelector<HTMLElement>('input, button')?.focus({ preventScroll: true });
    root.current?.scrollTo({ top: 0 });
  }, [step]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);

  const body: ReactNode[] = [
    <>
      <Choice legend="What kind of mission is it?" why={WHY.vehicle} options={VEHICLE} value={a.vehicle} onChange={(v) => set({ vehicle: v, stayDays: v === 'crewed' ? 6.5 : 14 })} />
      <Choice legend="What is the main goal?" why={WHY.goal} options={GOAL} value={a.goal} onChange={(v) => set({ goal: v })} />
    </>,
    <>
      <fieldset className="af-q">
        <legend className="af-q__legend">When do you want to land?</legend>
        <p className="af-q__why">{WHY.date}</p>
        <input
          className="af-input"
          type="date"
          aria-label="Earliest landing date (UTC)"
          min="1969-01-01"
          max="2040-11-30"
          value={new Date(a.startMs).toISOString().slice(0, 10)}
          onChange={(e) => {
            const ms = Date.parse(`${e.target.value}T00:00:00Z`);
            if (Number.isFinite(ms)) set({ startMs: ms });
          }}
        />
        <p className="af-q__why">Dates are UTC. Sun and Earth positions exist for 1969 to 1972, 2019 and 2024 to 2040.</p>
      </fieldset>
      <Choice legend="How flexible is the date?" why={WHY.flex} options={FLEX} value={String(a.flexDays) as '0' | '14' | '30'} onChange={(v) => set({ flexDays: Number(v) as 0 | 14 | 30 })} />
      <Choice
        legend="How long will you stay?"
        why={WHY.stay}
        options={STAY.map((s) => ({ value: String(s.days), label: s.label, hint: s.hint }))}
        value={String(a.stayDays)}
        onChange={(v) => set({ stayDays: Number(v) })}
      />
      <StayBar stayDays={a.stayDays} />
    </>,
    <>
      <Choice legend="How does your lander get power in the dark?" why={WHY.power} options={POWER} value={a.power} onChange={(v) => set({ power: v })} />
      <Choice legend="How long can you go without hearing from Earth?" why={WHY.silence} options={SILENCE} value={a.silence} onChange={(v) => set({ silence: v })} />
    </>,
    <>
      <Choice legend="Where on the Moon?" why={WHY.region} options={REGION} value={a.region} onChange={(v) => set({ region: v })} />
      <RegionSketch region={a.region} />
      <Choice
        legend="Include sites with no terrain data?"
        why={WHY.flat}
        options={[
          { value: 'yes', label: 'Include, and flag them', hint: 'Shown with a flat-horizon warning.' },
          { value: 'no', label: 'Leave them out', hint: 'Only sites with terrain-aware data.' },
        ]}
        value={a.includeFlat ? 'yes' : 'no'}
        onChange={(v) => set({ includeFlat: v === 'yes' })}
      />
      <fieldset className="af-q">
        <legend className="af-q__legend">Steepest slope you can land on (optional)</legend>
        <p className="af-q__why">{WHY.slope}</p>
        <span className="af-inline">
          <input
            className="af-input"
            type="number"
            min={0}
            max={45}
            inputMode="decimal"
            placeholder="Not sure"
            aria-label="Steepest landing slope in degrees"
            value={a.maxSlopeDeg ?? ''}
            onChange={(e) => set({ maxSlopeDeg: e.target.value === '' ? null : Number(e.target.value) })}
          />
          <span className="af-q__why">degrees</span>
        </span>
      </fieldset>
    </>,
    <>
      <Choice legend="If two sites are close, which matters more?" why={WHY.priority} options={PRIORITY} value={a.priority} onChange={(v) => set({ priority: v })} />
      <section className="af-review" aria-label="Your answers">
        <h3 className="af-q__legend">Your answers</h3>
        <p>{summarize(a)}</p>
      </section>
    </>,
  ];
  const last = step === STEPS.length - 1;

  return (
    <div className="af" role="dialog" aria-modal="true" aria-label="Plan a mission" ref={root}>
      <header className="af-top">
        <span className="af-brand">CeyNova</span>
        <button type="button" className="af-ghost" onClick={onClose}>
          Close
        </button>
      </header>
      <div className="af-main">
        <ol className="af-steps" aria-label="Steps">
          {STEPS.map((s, i) => (
            <li key={s}>
              <button type="button" className="af-step" aria-current={i === step ? 'step' : undefined} data-done={i < step} onClick={() => setStep(i)}>
                <span className="af-step__n">{i + 1}</span>
                {s}
              </button>
            </li>
          ))}
        </ol>
        <h1 className="af-title">{step === 0 ? 'Tell us about your mission' : STEPS[step]}</h1>
        {body[step]}
      </div>
      <footer className="af-foot">
        <button type="button" className="af-ghost" disabled={step === 0} onClick={() => setStep(step - 1)}>
          Back
        </button>
        {last ? (
          <button type="button" className="af-go" onClick={() => onSubmit(a)}>
            Show me where
          </button>
        ) : (
          <button type="button" className="af-go" onClick={() => setStep(step + 1)}>
            Next
          </button>
        )}
      </footer>
    </div>
  );
}
