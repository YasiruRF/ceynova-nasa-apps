# CeyNova project audit and redesign status

Audit date 2026-11-15, branch `integrate/t2.4-t2.6`. Statuses below are from reading the code and one browser pass of the dev build. They are not a scientific validation.

## Architecture
React 19 + TypeScript + Vite, raw WebGL2 (`web/src/gl`), plain CSS tokens (`web/src/ui/tokens.css`), no UI/chart/state libraries. Science lives in `web/src/core` (ephemeris, visibility, metrics, events, scoring, power, clock), heavy work in a Web Worker, data loaders in `web/src/data`, optional Python backend (`backend/`) for custom-point horizons. One external clock store drives every view. Deploy: Vercel.

## Design language (preserved)
Black ground, white levels for text, one red accent (`--accent-red`), data colours sun amber / Earth blue, Inter + JetBrains Mono, uppercase mono HUD labels, `--ease-praxis` motion. Reused as is.

## Feature inventory
| Feature | Status | Evidence |
|---|---|---|
| 3D Moon, pins, orbit/zoom, flyTo | WORKING | `gl/scenes/moon.ts`, `MoonView` |
| System scale (Earth/Moon/Sun) | WORKING | `MoonView` |
| Site view (local sky + horizon) | WORKING | `SiteView` |
| Sun/Earth ephemeris and interpolation | WORKING | `core/ephemeris.ts`, tests |
| Sun above terrain horizon, line of sight to Earth, intervals | WORKING | `core/visibility.ts` |
| Metrics, events (rise/set), clock, timeline, playback | WORKING | `core/metrics.ts`, `ui/Timeline`, `ui/TimeControls` |
| Site catalogue with tiers | PARTIAL | `data/sites.ts`; historical vs planned vs proposed labelling in UI UNVERIFIED |
| Custom coordinates | PARTIAL | needs backend/DEM coverage; falls back to geometric |
| Terrain-aware horizon | PARTIAL | only sites with horizon files |
| Compare | PARTIAL | A/B; third scenario UNVERIFIED |
| Constraint profiles and scoring | PARTIAL | example profiles; free user thresholds UNVERIFIED |
| Power panel | PARTIAL | illustrative only, labelled |
| Planner / Game modes, challenges, learn, method panel | WORKING | `ui/Challenges`, `ui/Learn`, `ui/MethodPanel` |
| Permalinks | WORKING | `core/permalink.ts` |
| Slope / elevation layer | MISSING | needs LOLA rasters |
| Solar incidence angle | MISSING | needs surface orientation inputs |
| Communication link (beyond geometry) | MISSING | needs antenna and link-budget data |
| Dedicated mobile layout | PARTIAL | panels become a bottom sheet at 640 px; header scrolls; no separate mobile flow |

## Main clutter source found
The Moon view header showed 14 equal-weight buttons (Moon, System, Timeline plus 11 panels), and the time dock is large and always open.

See IMPLEMENTATION_STATUS.md for what changed and what is still open.
