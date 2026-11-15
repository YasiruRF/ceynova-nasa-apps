# Implementation status (redesign)

Verified 2026-11-15: `tsc --noEmit` clean, 589 tests pass (2 skipped, pre-existing), dev build exercised in the browser at desktop and 375 px width. Planner added after the first commit.

## Built
| Item | Where | Verified |
|---|---|---|
| Explore / Evaluate / Compare shell + More menu | `ui/ShellNav` | desktop and phone width; menu portal, Escape closes |
| Guided Evaluate: Site, Date, Results | `ui/EvaluateFlow` | selected Shackleton rim, reached results with real metrics |
| Simple / Science detail | `EvaluateFlow`, state in `useWorkspace` | Science adds cards and method; scenario kept |
| Terrain / slope placeholder from the registry | `EvaluateFlow` TerrainNote, `core/capabilities.ts` | shows "awaiting validated elevation data" |
| Slim time dock | `ui/TimeControls` | 61 px collapsed vs 112 px open (site selected) |
| Capability registry (7 statuses, 12 capabilities) | `core/capabilities.ts` | typecheck |
| Mission planner: own requirements, 1 to 6 scenarios (add, duplicate, remove, edit site and date), outcome per scenario, summary | `ui/MissionPlanner`, `core/missionPlanner.ts` (+3 tests) | 2 scenarios, differing outcomes (Confirmed / Possible) from real metrics |
| Mission advisor: 5-step questionnaire page (11 questions, each with why), then Moon beside a results panel with ring gauges, Sun/Earth/both timeline bars, plain-language why, per-limit checks, all-sites list, and verdict rings on the Moon pins | `ui/Advisor`, `core/missionAdvisor.ts` (+4 tests), `docs/Mission_Questionnaire.md` | Crewed south-pole answers returned 5 sites that fit; solar-only 29.5-day answers returned "does not fit" with closest sites and real numbers (e.g. Chang'e-4 far side: 0% Earth) |
| Docs: audit, product spec, design system, backend contracts | `docs/` | written |

## Not built or not verified
- **Compare panel** itself is still A/B; the planner handles 3 to 6 scenarios.
- **Saved and recent locations**: not built. Planner scenarios live in memory for the session only (not in the permalink).
- **Planner limits**: lander class fixed to medium; slope, power and link requirements are not offered because their data is missing.
- **Dedicated full-screen technical view on mobile**, haptics, adaptive resolution beyond existing `gl/quality.ts`: not built.
- **Site kind labelling** (historical vs planned vs proposed): data field exists in docs only; UI not verified.
- **Backend services 1 to 4 and 6** in BACKEND_CONTRACTS.md: not built. No mock services were added, so nothing fake is shown.
- **No new unit tests** for ShellNav, EvaluateFlow or the registry; only manual browser checks and the existing suite.
- **Accessibility audit** (screen reader pass, contrast measurement of new elements) not run; new controls use native buttons, `aria-current`, `aria-expanded`.
- Planner/Game mode and the new detail toggle are separate settings.
- **Advisor limits**: answers are not saved across reloads or in the permalink; slope, hazards, shadowed regions and link budget are asked or noted but not scored; ranking weights are an assumption shown on screen; lander class fixed to medium; up to 5 start dates tried when flexible; Apollo and other flat-horizon sites are included by default and flagged.
- Plan tab now opens the advisor; the earlier scenario planner moved to More as "Scenarios".
