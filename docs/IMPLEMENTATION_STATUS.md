# Implementation status (redesign)

Verified 2026-11-15: `tsc --noEmit` clean, 613 tests pass (2 skipped, pre-existing), dev build exercised in the browser at desktop and 375 px width. Planner added after the first commit.

## Built
| Item | Where | Verified |
|---|---|---|
| Explore / Evaluate / Compare shell + More menu | `ui/ShellNav` | desktop and phone width; menu portal, Escape closes |
| Guided Evaluate: Site, Date, Results | `ui/EvaluateFlow` | selected Shackleton rim, reached results with real metrics |
| Simple / Science detail | `EvaluateFlow`, state in `useWorkspace` | Science adds cards and method; scenario kept |
| Terrain / slope placeholder from the registry | `EvaluateFlow` TerrainNote, `core/capabilities.ts` | shows "awaiting validated elevation data" |
| Slim time dock | `ui/TimeControls` | 61 px collapsed vs 112 px open (site selected) |
| Capability registry (7 statuses, 12 capabilities) | `core/capabilities.ts` | typecheck |
| Planner page (Plan tab): Back to Moon, Plan / Evaluate / Compare tabs and a hamburger More menu on the left; Where to land on the right beside the Moon; selected-site card hidden | `ui/ShellNav`, `ui/Workspace`, `ui/MoonView` | Entered, switched tabs, opened More > Method in the left panel |
| Mission Planner, 3 steps: mission questions and limits (presets, sliders, live triage), trade-offs with a 365-day launch strip and top-3 windows, surface operations bar with critical events, schedule table and Copy Mission Brief | `ui/MissionPlanner`, `core/planner.ts` (+20 tests) | Real data: 154 of 365 days Confirmed for Malapert massif; Load window moved the clock and Compare B (+322 d); schedule and table rendered |
| Where to land panel: triage counts, top match with rings, timelines, why, checks, all sites, not-checked list; Moon pins show Confirmed / Possible / Fail | `ui/MissionPlanner/WhereToLand.tsx` | Pins carried outcomes |
| Site view: every on-screen value is callable (site badge, compass, time, Sun, Earth, scale, mission window) and opens its panel in a drawer; a Data hamburger lists all 12 panels | `ui/SiteView`, `ui/ShellNav` (menuOnly) | In the site view, each of 7 items opened the right panel; Data > Compare opened and Close worked |
| Planner step 4, Flight and time path: transit-time choice, a rendered spacecraft flying a schematic Earth-to-Moon route with numbered phases, play/pause/scrub, the phase list with dates, and a flight/surface bar | `ui/MissionPlanner/FlightPath.tsx`, `core/flight.ts` (+4 tests) | Flew and landed in the browser; Next is enabled on every step (last one returns to step 1) |
| Travel lines (Show paths box, default on): Sun and Earth direction paths on the Moon view; in System view Earth's track, the Moon's orbit ring (schematic), Earth's orbit direction (schematic) and a line to the Sun; solid and bright for the past, dashed for the future, hidden behind the Moon and Earth | `ui/MoonView/travelLines.ts`, `core/trails.ts` (+5 tests) | Drawn in Moon and System scale |
| Show paths box glides to whichever side has less panel on it | `ui/MoonView/PathsToggle.tsx` | Right when the left was busy, left when free |
| Panels glide on every move, lift while dragged and settle when dropped; reduced motion switches this off | `ui/PanelManager/PanelManager.css` | CSS only; not exercised with a drag test |
| Permalink `plan=` restores planner parameters and the loaded window | `core/planner.ts` encode/decode, `core/permalink.ts` | Round-trip tests; URL updated in the browser |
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
- **Planner limits**: the mast height is recorded only; the 365-day strip uses Sun and darkness only (Earth is checked for the top windows); lander class fixed to medium; slope, hazards, shadowed regions and radio link are noted but not scored; ranking weights are an assumption; the planner's earlier multi-scenario list was removed (Compare covers A/B).
- **Spec differences**: outcome colours use the existing palette plus ring and hatch shapes (no emerald or coral added); tokens live in `web/src/ui/tokens.css`, not `web/src/styles/tokens.css`; the tab is labelled Plan; offline service-worker work for presets and mobile bottom-sheet behaviour were not verified or changed; opening a shared plan link while the page has zero width can place both panels on the left.
- **Travel lines**: the Sun and Earth paths use ephemeris samples; the Moon orbit ring and Earth's orbit direction use the Moon's north pole as the orbit normal and mean motion, so they are schematic. In System view the line to the Sun is off scale. The Moon view shows direction rings, not the Moon's own orbit.
- **Flight path**: the route, phase timing and transit time are assumptions (transit default 4 d). It is not a trajectory design and not to scale.
