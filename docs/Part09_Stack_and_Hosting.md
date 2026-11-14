# Part 9 — Stack and hosting

Status: decided by the team lead. Items marked **Unverified** have not been confirmed.

## Frontend

- React + TypeScript on **Vite**, as a static single-page app. No server rendering.
- No three.js and no chart library (Part 7). Renderer is raw WebGL2.
- **Styling:** plain CSS with variables from `Design_Language.md`. No Tailwind.
- **State:** a small external store read with React's `useSyncExternalStore`. No state library. The clock lives outside React state (Part 1).
- **Draggable panels:** a small hook on pointer events. No library.
- **Heavy maths:** interval computation runs in a Web Worker.
- **Fonts:** Inter and JetBrains Mono, self-hosted, not loaded from Google Fonts.

## Dependencies (complete list)

| Area | Packages |
|---|---|
| Web app | React, React DOM, TypeScript, Vite, Vitest |
| Pipeline | spiceypy, numpy, rasterio, numba |
| Backend | FastAPI, uvicorn |

## Repository

One repository:

```
web/        frontend
pipeline/   SPICE ephemeris and horizon computation
backend/    FastAPI horizon service
data/       generated data (kernels and DEMs are downloaded, see Prerequisites.md)
docs/       these documents
```

The project folder is **not** a git repository yet. Initialising one is a step that needs the team lead's approval.

## Hosting

- **Frontend and data files:** static hosting. Vercel is the default, since the design reference is already hosted there. Cloudflare Pages is the alternative. **Unverified:** current file-count and size limits for about 89 MB of yearly ephemeris files. Check before choosing; until then the default stands.
- **Backend:** Render (see Part 4 for cold-start and memory caveats).
- **Deploys:** push to GitHub, automatic preview URLs, and a tagged release (`v1.0-hackathon`) for the submission.

## Offline resilience

- A minimal service worker caches the app shell and the ephemeris years and horizon files needed for the demo, so the demo survives venue wifi failing.
- Cache names are versioned so a late fix cannot be hidden by a stale cache. Test in a private window.

## Graceful degradation

- Charts, timelines, cards and comparison are Canvas 2D and HTML, so the core works without WebGL2.
- If WebGL2 is unavailable, the 3D views are replaced by a notice and the 2D companion view.

## Tests

- **Vitest:** metrics (always above, always below, crossing, data gaps, intervals cut by the window edge).
- **Pytest:** pipeline (frame check, parallax, interpolation error, horizon rotation).
- **Golden file:** app output compared against validated reference values.

## Data format

- Ephemeris files: a small JSON header plus little-endian float32 arrays, one file per year, compressed by the host.
- The format is versioned so pipeline and app cannot drift apart.

## Risks and open items

- The shader contract (units, frames, uniforms) still has no owner (deferred in Part 1). It is the main integration risk between the two AI authors' shader code.
- Service workers are easy to get wrong; keep the worker minimal and cache-first only for versioned static data.
- `rasterio` and `numba` on a small free backend instance may hit build-time or RAM limits (**unverified**).
- Browser targets: modern evergreen browsers and iOS Safari with WebGL2. **Unverified** which iOS versions are needed.
