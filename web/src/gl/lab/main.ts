import '../../ui/tokens.css';
import './lab.css';
import { BodyRenderer, lookAt, placeBodies, type FrameInputs, type QualityTier } from '../bodies';
import { createGlContext } from '../context';
import { RenderLoop } from '../loop';
import { add, normalize, scale, type Vec3 } from '../math';
import { PostChain, pickHdrFormat } from '../post/chain';
import { QualityController } from '../quality';

/**
 * Shader lab (task T4.1): shows the Moon, Earth and Sun shaders and the post chain so they
 * can be judged on their own. Every input here is MOCK and labelled so on screen; the real
 * scenes (T4.3, T4.4) take the same FrameInputs from the clock.
 *
 * URL options: ?view=moon|earth|sun|rise  ?sun=<degrees>  ?q=high|low  ?ldr=1  ?still=1
 * ?yaw= ?pitch= (radians) ?zoom=
 * plus ?dpr= and ?scale= from the quality controller.
 */

type View = 'moon' | 'earth' | 'sun' | 'rise';

const VIEWS: Record<View, { label: string; exposure: number; distance: number }> = {
  moon: { label: 'Moon', exposure: 0, distance: 3.4 },
  earth: { label: 'Earth', exposure: 0, distance: 3.2 },
  sun: { label: 'Sun', exposure: -6.0, distance: 3.6 },
  rise: { label: 'Earth from the Moon', exposure: 0, distance: 1.8 },
};

// MOCK values, for looking at the shaders only. 384 400 km is the mean Earth-Moon distance
// and 149 597 870.7 km is one astronomical unit; neither is a position at any real time.
const MOCK_EARTH_POS_KM: Vec3 = [384_400, 0, 0];
const MOCK_SUN_DIST_KM = 149_597_870.7;

const params = new URLSearchParams(window.location.search);
const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

function start(): void {
  const canvas = $<HTMLCanvasElement>('lab-canvas');
  const notice = $('lab-notice');
  const ctx = createGlContext(canvas);
  if (!ctx.ok) {
    notice.hidden = false;
    notice.textContent = ctx.reason;
    return;
  }
  const { gl, extensions } = ctx;

  const coarse = window.matchMedia('(pointer: coarse)').matches;
  const q = params.get('q');
  const tier: QualityTier = q === 'high' || q === 'low' ? q : coarse ? 'low' : 'high';
  const format = pickHdrFormat(extensions, params.get('ldr') === '1');
  const still = params.get('still') === '1';

  let bodies: BodyRenderer;
  let post: PostChain;
  try {
    bodies = new BodyRenderer(gl, { ldr: format === 'rgba8', tier });
    post = new PostChain(gl, format);
  } catch (err) {
    notice.hidden = false;
    notice.textContent = `3D view unavailable: ${(err as Error).message}`;
    return;
  }
  const quality = new QualityController();

  const state = {
    view: (params.get('view') as View) in VIEWS ? (params.get('view') as View) : ('moon' as View),
    sunDeg: Number(params.get('sun') ?? 55),
    yaw: Number(params.get('yaw') ?? 0.5),
    pitch: Number(params.get('pitch') ?? 0.18),
    zoom: Number(params.get('zoom') ?? 1),
    timeS: 0,
  };

  const sunSlider = $<HTMLInputElement>('lab-sun');
  const exposureSlider = $<HTMLInputElement>('lab-exposure');
  const bloomBox = $<HTMLInputElement>('lab-bloom');
  const grainBox = $<HTMLInputElement>('lab-grain');
  const motionBox = $<HTMLInputElement>('lab-motion');
  const meta = $('lab-meta');
  sunSlider.value = String(state.sunDeg);
  exposureSlider.value = String(VIEWS[state.view].exposure);
  motionBox.checked = !still && tier === 'high';

  const inputs = (): FrameInputs => {
    const a = (state.sunDeg * Math.PI) / 180;
    const spin = 0.6 + state.timeS * 0.01; // MOCK Earth rotation about its axis
    return {
      sunDir: normalize([Math.cos(a), Math.sin(a), 0.03]),
      earthPosKm: MOCK_EARTH_POS_KM,
      sunDistKm: MOCK_SUN_DIST_KM,
      earthRot: [Math.cos(spin), -Math.sin(spin), 0, Math.sin(spin), Math.cos(spin), 0, 0, 0, 1],
      timeS: state.timeS,
    };
  };

  const camera = (frame: FrameInputs) => {
    const tanHalfFov = Math.tan((38 * Math.PI) / 360);
    const all = placeBodies(frame);
    const orbit: Vec3 = [
      Math.cos(state.pitch) * Math.cos(state.yaw),
      Math.cos(state.pitch) * Math.sin(state.yaw),
      Math.sin(state.pitch),
    ];
    if (state.view === 'rise') {
      // Just above the Moon, placed so Earth sits a few degrees above the Moon's edge.
      const height = VIEWS.rise.distance * state.zoom;
      const dip = Math.acos(Math.min(1, 1 / height)); // how far the edge of the Moon is below level
      const theta = Math.PI / 2 + dip - 0.05 - state.pitch * 0.1;
      const up: Vec3 = [Math.cos(theta), Math.sin(theta), Math.sin(state.yaw - 0.5) * 0.05];
      const eye = scale(normalize(up), height);
      const earth = all.find((b) => b.kind === 'earth')!;
      const target = add(earth.pos, scale(normalize(up), -14));
      return lookAt(eye, target, normalize(up), Math.tan((14 * Math.PI) / 360));
    }
    const body = all.find((b) => b.kind === state.view)!;
    const eye = add(body.pos, scale(orbit, body.radius * VIEWS[state.view].distance * state.zoom));
    return lookAt(eye, body.pos, [0, 0, 1], tanHalfFov);
  };

  const resize = (): void => {
    const dpr = quality.effectiveDpr(window.devicePixelRatio || 1);
    const w = Math.max(1, Math.floor(canvas.clientWidth * dpr));
    const h = Math.max(1, Math.floor(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    post.resize(w, h);
  };

  let fps = 0;
  const loop = new RenderLoop({
    onFrame: (dtSec) => {
      const t0 = performance.now();
      if (motionBox.checked) state.timeS += dtSec;
      resize();
      const frame = inputs();
      post.beginScene();
      bodies.draw(camera(frame), frame, canvas.width, canvas.height);
      post.render({
        exposure: Math.pow(2, Number(exposureSlider.value)),
        bloomStrength: bloomBox.checked ? 0.9 : 0,
        bloomThreshold: 1.0,
        grain: grainBox.checked ? 0.028 : 0,
        timeS: state.timeS,
      });
      if (!still && quality.recordFrameMs(performance.now() - t0)) loop.invalidate();
      const qs = quality.getState();
      meta.innerHTML =
        `FPS ${fps} · ${canvas.width}×${canvas.height}<br>` +
        `Buffers ${format.toUpperCase()} · Tier ${tier} · Scale ${qs.resolutionScale.toFixed(1)}`;
    },
    onFps: (next) => {
      fps = next;
    },
  });

  const redraw = (): void => loop.invalidate();
  const viewRow = $('lab-views');
  (Object.keys(VIEWS) as View[]).forEach((v) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = VIEWS[v].label;
    b.setAttribute('aria-pressed', String(v === state.view));
    b.addEventListener('click', () => {
      state.view = v;
      state.zoom = 1;
      exposureSlider.value = String(VIEWS[v].exposure);
      viewRow.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      redraw();
    });
    viewRow.appendChild(b);
  });
  sunSlider.addEventListener('input', () => {
    state.sunDeg = Number(sunSlider.value);
    redraw();
  });
  for (const el of [exposureSlider, bloomBox, grainBox]) el.addEventListener('input', redraw);
  motionBox.addEventListener('input', () => loop.setContinuous(motionBox.checked));

  let drag: { x: number; y: number } | null = null;
  canvas.addEventListener('pointerdown', (e) => {
    drag = { x: e.clientX, y: e.clientY };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    state.yaw -= (e.clientX - drag.x) * 0.006;
    state.pitch = Math.max(-1.45, Math.min(1.45, state.pitch + (e.clientY - drag.y) * 0.006));
    drag = { x: e.clientX, y: e.clientY };
    redraw();
  });
  canvas.addEventListener('pointerup', () => (drag = null));
  canvas.addEventListener('pointercancel', () => (drag = null));
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      state.zoom = Math.max(0.4, Math.min(12, state.zoom * Math.exp(e.deltaY * 0.001)));
      redraw();
    },
    { passive: false },
  );

  window.addEventListener('resize', redraw);
  document.addEventListener('visibilitychange', () => loop.handleVisibilityChange());
  loop.setContinuous(motionBox.checked);
  redraw();
  void bodies
    .loadTextures(import.meta.env.BASE_URL, redraw)
    .then(() => document.body.setAttribute('data-ready', '1'))
    .catch((err: Error) => {
      notice.hidden = false;
      notice.textContent = `Texture load failed: ${err.message}`;
    });
}

start();
