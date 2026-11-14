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

## Folder layout

- `src/core/` — pure TypeScript science, geometry, visibility, metrics, clock store, config, shared types
- `src/data/` — data loaders and backend client
- `src/ui/` — presentation components and design tokens
- `src/gl/` — raw WebGL2 renderer and shaders
- `src/worker/` — Web Worker for interval computation
