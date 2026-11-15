import { useEffect, useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import './FeatureTour.css';

export const TOUR_STORAGE_KEY = 'ceynova.tour.done';

export interface TourStep {
  selector: string;
  title: string;
  body: string;
}

const TOUR_STEPS: readonly TourStep[] = [
  {
    selector: '.mv-pins',
    title: '3D Moon & Landing Pins',
    body: 'Drag anywhere to orbit the Moon and scroll or pinch to zoom. Click any glowing pin to inspect a site, view its metrics, or descend into its 3D sky view.',
  },
  {
    selector: '.mv-header__group[aria-label="3D scales"]',
    title: 'Moon & System Scale',
    body: 'Switch between a close-up of the Moon and the Earth–Moon–Sun system view to see where sunlight and Earthshine are coming from.',
  },
  {
    selector: '.sn-burger',
    title: 'Tools & Panels (More)',
    body: 'Open panels like Evaluate, Compare, Metrics, Clearance, Sky path, or Timeline. Every panel has an × button to close it and return to Explore.',
  },
  {
    selector: '.mv-meta',
    title: 'Live Mission Readout',
    body: 'Displays the current simulation UTC time, the sub-solar point on the Moon, and which scale you are viewing.',
  },
  {
    selector: '.mv-paths',
    title: 'Paths & Custom Pins',
    body: 'Toggle Sun and Earth direction lines, or drop your own custom pin anywhere on the lunar surface to test a new landing spot.',
  },
  {
    selector: '.tc',
    title: 'Time & Window Controls',
    body: 'Play, pause, scrub through days, or change the mission date window to watch how shadows and Earth visibility evolve over time.',
  },
];

interface Rect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export interface FeatureTourProps {
  open: boolean;
  onClose: () => void;
  steps?: readonly TourStep[];
}

/**
 * Step-by-step spotlight guide that highlights each workspace control in plain words.
 */
export function FeatureTour({ open, onClose, steps = TOUR_STEPS }: FeatureTourProps) {
  const [stepIndex, setStepIndex] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);

  useEffect(() => {
    if (open) setStepIndex(0);
  }, [open]);

  const step = steps[stepIndex];

  useLayoutEffect(() => {
    if (!open || !step) return;
    const measure = () => {
      const el = document.querySelector(step.selector);
      if (!el) {
        setRect(null);
        return;
      }
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) {
        setRect(null);
        return;
      }
      const pad = 6;
      setRect({
        top: Math.max(4, r.top - pad),
        left: Math.max(4, r.left - pad),
        width: r.width + pad * 2,
        height: r.height + pad * 2,
      });
    };
    measure();
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [open, step]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') {
        if (stepIndex >= steps.length - 1) onClose();
        else setStepIndex((i) => i + 1);
      } else if (e.key === 'ArrowLeft' && stepIndex > 0) {
        setStepIndex((i) => i - 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, stepIndex, steps.length, onClose]);

  if (!open || !step) return null;

  const isLast = stepIndex === steps.length - 1;
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1200;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const cardW = Math.min(340, vw - 24);

  let cardStyle: React.CSSProperties;
  if (!rect || rect.height > vh * 0.65) {
    cardStyle = { left: '50%', top: '50%', transform: 'translate(-50%, -50%)', width: cardW };
  } else {
    const spaceBelow = vh - (rect.top + rect.height);
    const placeBelow = spaceBelow >= 210 || rect.top < 200;
    const top = placeBelow ? Math.min(vh - 200, rect.top + rect.height + 12) : Math.max(12, rect.top - 196);
    const left = Math.max(12, Math.min(vw - cardW - 12, rect.left));
    cardStyle = { top, left, width: cardW };
  }

  return createPortal(
    <div className="ft-backdrop" role="dialog" aria-modal="true" aria-label={`Guide step ${stepIndex + 1} of ${steps.length}: ${step.title}`}>
      {rect && (
        <div
          className="ft-spotlight"
          aria-hidden="true"
          style={{ top: rect.top, left: rect.left, width: rect.width, height: rect.height }}
        />
      )}
      <div className="ft-card" style={cardStyle}>
        <div className="ft-card__head">
          <span className="ft-card__step">
            Step {stepIndex + 1} / {steps.length}
          </span>
          <button type="button" className="ft-card__skip" onClick={onClose} aria-label="Close guide">
            Skip ×
          </button>
        </div>
        <h2 className="ft-card__title">{step.title}</h2>
        <p className="ft-card__body">{step.body}</p>
        <div className="ft-card__actions">
          <button
            type="button"
            className="ft-btn"
            disabled={stepIndex === 0}
            onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
          >
            Back
          </button>
          <button
            type="button"
            className="ft-btn ft-btn--primary"
            onClick={() => (isLast ? onClose() : setStepIndex((i) => i + 1))}
          >
            {isLast ? 'Done' : 'Next'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
