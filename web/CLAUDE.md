# web/CLAUDE.md — the app (React, TypeScript, Vite)

Read the root `CLAUDE.md` first. These rules add to it. The specification is in `docs/`: `Part07_Visualisations.md`, `Part08_Comparison_and_Scoring.md`, `Part09_Stack_and_Hosting.md`, and `docs/CONTRACTS.md` sections 6 to 10.

## Stack (complete; do not add to it)

React, React DOM, TypeScript, Vite, Vitest. Plain CSS using `src/ui/tokens.css`. No three.js, no chart library, no state library, no CSS framework, no UI component library. Charts are drawn on Canvas 2D by hand. The clock is an external store read with `useSyncExternalStore`.

## Folder map

| Path | Content | Rule |
|---|---|---|
| `src/core/` | Pure TypeScript: ephemeris, geometry, visibility, metrics, events, scoring, power, clock, config, types | No DOM, no React, no network. Fully unit-tested. Types come from `CONTRACTS.md` section 6. |
| `src/data/` | Loaders and the backend client | Handles missing files and backend failure; the app never breaks if the backend is down. |
| `src/worker/` | Web Worker that computes intervals | Heavy maths lives here, not on the main thread. |
| `src/ui/` | Panels, charts, cards, controls, tokens | Presentation only; reads from `core`. |
| `src/gl/` | Renderer and shaders | Has its own `CLAUDE.md`. |
| `src/content/` | Explainer text | Written for accuracy and plain language. |

## Rules

1. **Never compute science in the UI or in a shader.** Visibility, intervals and metrics come from `src/core/`. The renderer and charts only draw them.
2. **Per-frame time never goes in React state.** Use the clock store: the renderer subscribes every frame; panels subscribe at about 10 Hz.
3. **Margins and thresholds live in `src/core/config.ts`** and nowhere else.
4. **Fixed wording** (see the root file). Check every label, tooltip and explainer you write.
5. **Source tags:** every number and chart shows whether it is NASA data, derived or assumption. The tag component comes from the design system (T3.1).
6. **Text alternative for every chart:** a one-line summary and a data-table toggle.
7. **Tier badge always matches what was actually computed**, including after a backend failure (then it says geometric).
8. **Charts use two canvas layers:** a cached chart layer and a cursor layer, so scrubbing redraws only the cursor.
9. **Phones:** must work at 360 px wide; floating panels become a bottom sheet at 640 px and below; touch targets are large; the scrub control is large.
10. **Accessibility and contrast:** use the white levels in `docs/Design_Language.md`. Never convey state by colour alone (marginal is hatched; Find sites outcome also uses ring style and text).
11. **No network calls except** the app's own data files and the backend URL from `VITE_BACKEND_URL`. No analytics, no third-party scripts, no CDN fonts.
12. **Tests:** Vitest, next to the code. Required cases for visibility and metrics: always above, always below, crossing, data gap, interval cut by the window edge.

## Commands (confirm after T0.6 is merged)

`npm install`, `npm run dev`, `npm test`, `npm run build`. Run `npm test` before every commit.
