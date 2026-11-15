# Implementation status (redesign)

Verified 2026-11-15: `tsc --noEmit` clean, 582 tests pass (2 skipped, pre-existing), dev build exercised in the browser at desktop and 375 px width. Nothing committed.

## Built
| Item | Where | Verified |
|---|---|---|
| Explore / Evaluate / Compare shell + More menu | `ui/ShellNav` | desktop and phone width; menu portal, Escape closes |
| Guided Evaluate: Site, Date, Results | `ui/EvaluateFlow` | selected Shackleton rim, reached results with real metrics |
| Simple / Science detail | `EvaluateFlow`, state in `useWorkspace` | Science adds cards and method; scenario kept |
| Terrain / slope placeholder from the registry | `EvaluateFlow` TerrainNote, `core/capabilities.ts` | shows "awaiting validated elevation data" |
| Slim time dock | `ui/TimeControls` | 61 px collapsed vs 112 px open (site selected) |
| Capability registry (7 statuses, 12 capabilities) | `core/capabilities.ts` | typecheck |
| Docs: audit, product spec, design system, backend contracts | `docs/` | written |

## Not built or not verified
- **Third scenario** in Compare and user-defined feasibility thresholds in the UI: unverified/not built; the architecture (`core/scoring.ts`) supports profiles.
- **Saved and recent locations**, scenario add/duplicate/remove: not built.
- **Dedicated full-screen technical view on mobile**, haptics, adaptive resolution beyond existing `gl/quality.ts`: not built.
- **Site kind labelling** (historical vs planned vs proposed): data field exists in docs only; UI not verified.
- **Backend services 1 to 4 and 6** in BACKEND_CONTRACTS.md: not built. No mock services were added, so nothing fake is shown.
- **No new unit tests** for ShellNav, EvaluateFlow or the registry; only manual browser checks and the existing suite.
- **Accessibility audit** (screen reader pass, contrast measurement of new elements) not run; new controls use native buttons, `aria-current`, `aria-expanded`.
- Planner/Game mode and the new detail toggle are separate settings.
