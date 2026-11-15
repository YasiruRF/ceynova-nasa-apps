import { useEffect, useMemo, useRef, useState } from 'react';
import { sampleAt } from '../../core/ephemeris';
import { FLIGHT_PHASES, bezier, earthMoonDistanceKm, flightPlan, missionAt, pathFraction, transferMetrics, type P2 } from '../../core/flight';
import { formatTime, type Zone } from '../../core/planner';
import './FlightPath.css';

/** Schematic transfer curve from the parking orbit at Earth to the Moon (SVG units). Not to scale. */
const CURVE: [P2, P2, P2, P2] = [[112, 126], [212, 36], [404, 14], [505, 140]];
const EARTH = { x: 80, y: 150, r: 34 };
const MOON = { x: 520, y: 150, r: 15 };
const STARS = Array.from({ length: 46 }, (_, i) => ({ x: (i * 97 + 31) % 600, y: (i * 53 + 17) % 270, r: 0.5 + ((i * 7) % 5) / 6 }));
/** The first share of the slider is the flight, the rest is the surface stay. The bar is not to time scale. */
const FLIGHT_SHARE = 0.7;
const PLAY_MS = 16_000;

export interface FlightPathProps {
  touchdownMs: number;
  transitDays: number;
  surfaceDays: number;
  zone: Zone;
}

function Shuttle() {
  return (
    <g className="fp-ship" filter="url(#fp-glow)">
      <g className="fp-flame">
        <polygon points="-19,0 -31,-4.5 -46,0 -31,4.5" fill="url(#fp-fire)" />
      </g>
      <path d="M -3,-4 L -17,-24 L -22,-24 L -15,-3 Z" fill="url(#fp-hull)" stroke="#5b6270" strokeWidth="0.5" />
      <path d="M -3,4 L -17,24 L -22,24 L -15,3 Z" fill="url(#fp-hull)" stroke="#5b6270" strokeWidth="0.5" />
      <path d="M -21,-1.5 L -27,-9 L -22,-9 L -17,-1.5 Z" fill="#c9ced8" />
      <path d="M -20,-5.5 C -20,-6.5 8,-6.5 15,-2.2 L 22,0 L 15,2.2 C 8,6.5 -20,6.5 -20,5.5 Z" fill="url(#fp-hull)" stroke="#6b7280" strokeWidth="0.6" />
      <path d="M 10,-2.6 L 17,-0.8 L 17,0.8 L 10,2.6 Z" fill="#0b1220" opacity="0.85" />
      <path d="M -18,-3.4 L 6,-3.9" stroke="#fff" strokeOpacity="0.55" strokeWidth="0.7" />
    </g>
  );
}

/**
 * The flight from Earth to the Moon and the time path of the mission: a rendered spacecraft flies a schematic
 * transfer, a slider scrubs mission time, and the phases are listed with their dates. The curve, the phase
 * timing and the transit time are assumptions (see core/flight.ts); the touchdown date is your launch window.
 */
export function FlightPath({ touchdownMs, transitDays, surfaceDays, zone }: FlightPathProps) {
  const plan = useMemo(() => flightPlan(touchdownMs, transitDays, surfaceDays), [touchdownMs, transitDays, surfaceDays]);
  const distInfo = useMemo(
    // A touchdown date outside the loaded ephemeris years falls back to the mean distance instead of crashing the planner.
    () => earthMoonDistanceKm(touchdownMs, (ms) => { try { return sampleAt(ms); } catch { return null; } }),
    [touchdownMs],
  );
  const transfer = useMemo(() => transferMetrics(distInfo.km), [distInfo.km]);
  const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [s, setS] = useState(0); // 0..1 along the whole mission
  const [playing, setPlaying] = useState(!reduce);
  const raf = useRef(0);
  const sRef = useRef(0);
  sRef.current = s;

  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    const tick = (now: number) => {
      const next = Math.min(1, sRef.current + (now - last) / PLAY_MS);
      last = now;
      setS(next);
      if (next >= 1) setPlaying(false);
      else raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [playing]);

  const inFlight = s <= FLIGHT_SHARE;
  const tf = inFlight ? s / FLIGHT_SHARE : 1;
  const surf = inFlight ? 0 : ((s - FLIGHT_SHARE) / (1 - FLIGHT_SHARE)) * surfaceDays;
  const tMs = inFlight ? plan.launchMs + tf * (plan.touchdownMs - plan.launchMs) : plan.touchdownMs + surf * 86_400_000;
  const state = missionAt(plan, tMs);
  const u = pathFraction(tf);
  const pos = bezier(CURVE, u);
  const liveTransit = transfer.speedAt(u);
  const rel = (tMs - plan.touchdownMs) / 86_400_000;
  const passed = plan.phases.filter((p) => p.atMs <= tMs + 1);
  const current = passed[passed.length - 1];
  const phaseLabel = state.stage === 'surface' ? `On the surface, day ${surf.toFixed(1)} of ${surfaceDays}` : (current?.label ?? 'Pre-launch');

  const restart = () => {
    setS(0);
    setPlaying(true);
  };

  return (
    <figure className="fp">
      <svg className="fp-svg" viewBox="0 0 600 270" role="img" aria-label={`Schematic flight from Earth to the Moon. ${phaseLabel}.`}>
        <defs>
          <radialGradient id="fp-earth" cx="35%" cy="35%" r="75%">
            <stop offset="0%" stopColor="#7cc4ff" />
            <stop offset="55%" stopColor="#1f6fb5" />
            <stop offset="100%" stopColor="#0a2a4a" />
          </radialGradient>
          <radialGradient id="fp-moon" cx="35%" cy="35%" r="75%">
            <stop offset="0%" stopColor="#f1f1f1" />
            <stop offset="60%" stopColor="#a8a8ad" />
            <stop offset="100%" stopColor="#5a5a60" />
          </radialGradient>
          <linearGradient id="fp-hull" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="55%" stopColor="#d5d9e2" />
            <stop offset="100%" stopColor="#8d94a3" />
          </linearGradient>
          <linearGradient id="fp-fire" x1="1" y1="0" x2="0" y2="0">
            <stop offset="0%" stopColor="#ffd37a" />
            <stop offset="60%" stopColor="#f59e0b" />
            <stop offset="100%" stopColor="#f59e0b" stopOpacity="0" />
          </linearGradient>
          <filter id="fp-glow" x="-50%" y="-50%" width="200%" height="200%">
            <feDropShadow dx="0" dy="1" stdDeviation="2.2" floodColor="#9fc4ff" floodOpacity="0.45" />
          </filter>
        </defs>
        {STARS.map((st, i) => (
          <circle key={i} cx={st.x} cy={st.y} r={st.r} className="fp-star" />
        ))}
        {/* Moon's orbit around Earth, schematic */}
        <circle cx={EARTH.x} cy={EARTH.y} r={440} className="fp-moonorbit" />
        {/* Earth parking orbit */}
        <ellipse cx={EARTH.x} cy={EARTH.y} rx={50} ry={46} className="fp-parking" />
        <circle cx={EARTH.x} cy={EARTH.y} r={EARTH.r + 4} className="fp-atmo" />
        <circle cx={EARTH.x} cy={EARTH.y} r={EARTH.r} fill="url(#fp-earth)" />
        <text x={EARTH.x} y={EARTH.y + EARTH.r + 20} className="fp-label" textAnchor="middle">EARTH</text>
        <circle cx={MOON.x} cy={MOON.y} r={MOON.r} fill="url(#fp-moon)" />
        {state.stage === 'surface' && <circle cx={MOON.x} cy={MOON.y} r={MOON.r + 6} className="fp-pulse" />}
        <text x={MOON.x} y={MOON.y + MOON.r + 18} className="fp-label" textAnchor="middle">MOON</text>

        {/* Path: the whole route faint and dashed, the part already flown solid. */}
        <path d={`M ${CURVE[0][0]} ${CURVE[0][1]} C ${CURVE[1][0]} ${CURVE[1][1]}, ${CURVE[2][0]} ${CURVE[2][1]}, ${CURVE[3][0]} ${CURVE[3][1]}`} className="fp-route" />
        <path d={`M ${CURVE[0][0]} ${CURVE[0][1]} C ${CURVE[1][0]} ${CURVE[1][1]}, ${CURVE[2][0]} ${CURVE[2][1]}, ${CURVE[3][0]} ${CURVE[3][1]}`} className="fp-flown" pathLength={1} strokeDasharray={`${u} 2`} />
        {FLIGHT_PHASES.slice(0, 5).map((p, i) => {
          const q = bezier(CURVE, pathFraction(p.at));
          return (
            <g key={p.id} className="fp-phase" data-passed={p.at * transitDays * 86_400_000 + plan.launchMs <= tMs + 1}>
              <circle cx={q.x} cy={q.y} r={4.5} />
              <text x={q.x} y={q.y - 9} textAnchor="middle">{i + 1}</text>
            </g>
          );
        })}

        {state.stage === 'transit' ? (
          <g transform={`translate(${pos.x} ${pos.y}) rotate(${pos.angleDeg}) scale(0.78)`}>
            <Shuttle />
          </g>
        ) : (
          <g transform={`translate(${MOON.x} ${MOON.y - MOON.r - 4}) rotate(-90) scale(0.5)`}>
            <Shuttle />
          </g>
        )}
        <text x={596} y={262} className="fp-note" textAnchor="end">Schematic, not to scale</text>
      </svg>

      <div className="fp-controls">
        <button type="button" className="ws-toggle" onClick={() => (s >= 1 ? restart() : setPlaying((v) => !v))}>
          {s >= 1 ? 'Replay' : playing ? 'Pause' : 'Play'}
        </button>
        <input
          className="fp-range"
          type="range"
          min={0}
          max={1000}
          value={Math.round(s * 1000)}
          aria-label="Mission time, from launch to the end of the surface stay"
          aria-valuetext={`${formatTime(tMs, zone)}, ${phaseLabel}`}
          onChange={(e) => {
            setPlaying(false);
            setS(Number(e.target.value) / 1000);
          }}
        />
      </div>
      <p className="fp-now" role="status" aria-live="off">
        <strong>{formatTime(tMs, zone)}</strong>
        <span>{rel < 0 ? `T${rel.toFixed(1)} d` : `T+${rel.toFixed(1)} d`}</span>
        <span>{phaseLabel}</span>
        {state.stage === 'transit' && (
          <span>{Math.round(liveTransit.distKm).toLocaleString('en-US')} km · {liveTransit.speedKmS.toFixed(2)} km/s</span>
        )}
      </p>

      <dl className="fp-metrics" aria-label="Calculated transfer estimates">
        <div>
          <dt>Earth–Moon ({distInfo.source})</dt>
          <dd>{Math.round(distInfo.km).toLocaleString('en-US')} km</dd>
        </div>
        <div>
          <dt>Hohmann time</dt>
          <dd>{transfer.hohmannDays.toFixed(2)} d</dd>
        </div>
        <div>
          <dt>TLI Δv (185 km LEO)</dt>
          <dd>{transfer.tliDvKmS.toFixed(2)} km/s</dd>
        </div>
        <div>
          <dt>LOI Δv (100 km LLO)</dt>
          <dd>{transfer.loiDvKmS.toFixed(2)} km/s</dd>
        </div>
      </dl>

      <div className="fp-bar" aria-hidden="true">
        <span className="fp-bar__flight" style={{ width: `${FLIGHT_SHARE * 100}%` }}>Flight {transitDays} d</span>
        <span className="fp-bar__surface" style={{ width: `${(1 - FLIGHT_SHARE) * 100}%` }}>Surface {surfaceDays} d</span>
        <span className="fp-bar__cursor" style={{ left: `${s * 100}%` }} />
      </div>
      <p className="fp-cap">Bar widths are not to time scale.</p>

      <ol className="fp-phases" aria-label="Time path">
        {plan.phases.map((p, i) => (
          <li key={p.id} data-passed={p.atMs <= tMs + 1}>
            <span className="fp-phases__n">{i < 5 ? i + 1 : ''}</span>
            <span>
              <strong>{p.label}</strong>
              <span className="fp-phases__t">{formatTime(p.atMs, zone)} · {p.relDays === 0 ? 'T+0' : `T${p.relDays.toFixed(1)} d`}</span>
              <span className="fp-phases__note">{p.note}</span>
            </span>
          </li>
        ))}
        <li data-passed={tMs >= plan.surfaceEndMs - 1}>
          <span className="fp-phases__n" />
          <span>
            <strong>End of surface stay</strong>
            <span className="fp-phases__t">{formatTime(plan.surfaceEndMs, zone)} · T+{surfaceDays} d</span>
          </span>
        </li>
      </ol>
    </figure>
  );
}
