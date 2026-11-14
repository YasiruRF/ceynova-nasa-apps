import { useEffect, useRef, useState } from 'react';
import { createGlContext, type GlExtensions } from './gl/context';
import { RenderLoop } from './gl/loop';
import { QualityController } from './gl/quality';

export function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [glError, setGlError] = useState<string | null>(null);
  const [extensions, setExtensions] = useState<GlExtensions | null>(null);
  const [fps, setFps] = useState<number>(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctxResult = createGlContext(canvas);
    if (!ctxResult.ok) {
      setGlError(ctxResult.reason);
      return;
    }

    const { gl, extensions: exts } = ctxResult;
    setExtensions(exts);

    const quality = new QualityController();

    const resize = () => {
      const dpr = quality.effectiveDpr(window.devicePixelRatio || 1);
      const width = Math.max(1, Math.floor(canvas.clientWidth * dpr));
      const height = Math.max(1, Math.floor(canvas.clientHeight * dpr));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
    };

    const loop = new RenderLoop({
      onFrame: () => {
        const t0 = performance.now();
        resize();
        gl.clearColor(0, 0, 0, 1);
        gl.clear(gl.COLOR_BUFFER_BIT);
        const frameMs = performance.now() - t0;
        if (quality.recordFrameMs(frameMs)) {
          resize();
        }
      },
      onFps: (nextFps) => setFps(nextFps),
    });

    const onResize = () => {
      resize();
      loop.invalidate();
    };
    const onVisibility = () => loop.handleVisibilityChange();

    resize();
    loop.invalidate();
    window.addEventListener('resize', onResize);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibility);
      loop.dispose();
    };
  }, []);

  return (
    <main style={{ position: 'relative', width: '100%', height: '100%', background: '#000' }}>
      {glError ? (
        <section
          role="status"
          style={{
            padding: '24px',
            maxWidth: '480px',
            color: 'rgba(255,255,255,0.84)',
            fontFamily: 'var(--font-mono, monospace)',
            fontSize: '13px',
          }}
        >
          <p style={{ color: '#fff', margin: '0 0 8px' }}>3D view unavailable</p>
          <p style={{ margin: 0 }}>{glError}</p>
        </section>
      ) : (
        <canvas
          ref={canvasRef}
          aria-label="Lunar sky WebGL2 canvas"
          style={{ display: 'block', width: '100%', height: '100%' }}
        />
      )}

      <aside
        style={{
          position: 'fixed',
          top: '16px',
          right: '16px',
          fontFamily: 'var(--font-mono, monospace)',
          fontSize: '11px',
          color: 'rgba(255,255,255,0.66)',
          pointerEvents: 'none',
          textAlign: 'right',
        }}
      >
        <div>CEYNOVA · WEBGL2 HARNESS</div>
        {extensions && (
          <div>
            FPS {fps} · FLOAT {extensions.colorBufferFloat ? 'Y' : 'N'} · HALF{' '}
            {extensions.colorBufferHalfFloat ? 'Y' : 'N'} · LIN {extensions.textureFloatLinear ? 'Y' : 'N'}
          </div>
        )}
      </aside>
    </main>
  );
}
