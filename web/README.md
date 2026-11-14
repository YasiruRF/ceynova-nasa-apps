# CeyNova web app

React + TypeScript + Vite single-page app (`docs/Part09_Stack_and_Hosting.md`).

## Setup

```bash
cd web
npm install
```

## Environment variables

The shared `.env.example` lives at the repository root. `web/vite.config.ts` sets `envDir: '..'` so Vite reads `.env` from the repository root rather than requiring a duplicate `web/.env`.

Copy `.env.example` to `.env` at the repository root before running `npm run dev`.

## Commands

- `npm run dev` — start the Vite dev server (`http://localhost:5173`)
- `npm run build` — run `tsc --noEmit` and build `web/dist/`
- `npm test` — run Vitest (`vitest run`)
- `npm run preview` — preview the production build locally

## Data files

`vite.config.ts` serves the app's data files from `../data/` at `VITE_DATA_BASE_URL` (default `/data`, see `docs/API_KEYS.md`) during `npm run dev`, and copies them into `dist/data/` on `npm run build`: `ephemeris/<year>.bin`, `horizon/<site>_<class>.json` and `sites.json`. There is only one copy in git (T2.5, T3.9). If `VITE_DATA_BASE_URL` is a full URL, nothing is served or copied.

## Test pages

- `clock-lab.html` (dev only, not part of the build): the clock store, the panel hook and the worker. It shows frames per second and panel re-renders per second. Open `http://localhost:5173/clock-lab.html`.
- `site-lab.html` (dev only): the site picker. Switch the lander class (only `medium` has horizon files yet) or turn on the labelled mock terrain service. Open `http://localhost:5173/site-lab.html`.

## Folder layout

- `src/core/` — pure TypeScript science, geometry, visibility, metrics, clock store, config, shared types
- `src/data/` — data loaders and backend client
- `src/ui/` — presentation components and design tokens
- `src/gl/` — raw WebGL2 renderer and shaders
- `src/worker/` — Web Worker for interval computation
