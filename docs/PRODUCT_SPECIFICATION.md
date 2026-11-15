# CeyNova product specification (redesign)

## Purpose
Help a user answer: where to land, when, how much Sun, when Earth is in direct line of sight, and how sites and dates compare. Results are geometric visibility, never power, a communications link, or landing safety.

## Information architecture
Primary navigation, always visible: **Explore | Evaluate | Compare | Plan**. Moon / System scale switch sits beside it. Everything else is under **More** (Timeline, Sites, 2D view, Metrics, Clearance, Sky path, Find sites, Date, Power, Method, Learn). Implemented in `ui/ShellNav`.

| Experience | What it is | Implementation |
|---|---|---|
| Explore | The Moon is the screen. Orbit, zoom, select a pin, camera flies to it. No panel open. | `MoonView`, `gl/scenes/moon.ts` |
| Evaluate | One guided panel: 1 Site, 2 Date, 3 Results. Simple or Science detail. | `ui/EvaluateFlow` |
| Plan | Mission advisor: a questionnaire page (docs/Mission_Questionnaire.md) then the Moon beside a graphic results panel (best match, rings, timelines, why, other sites, what was not checked). The scenario planner (More > Scenarios) is the manual version: the user states requirements (min Sun share, min both-visible share, max dark stretch, max Earth blackout, mission length), adds 1 to 6 scenarios (site + start date), sees Meets / Possibly meets / Does not meet per scenario with the numbers, and a summary built from computed values. Requirements are the user's own, never NASA limits. | `ui/MissionPlanner`, `core/missionPlanner.ts`, `core/scoring.ts` |
| Compare | Existing A/B comparison and example constraint profiles. | `ui/Compare`, `core/scoring.ts` |

## Progressive disclosure
- **Simple**: one plain sentence from the computed metrics, the standing caveat, the terrain note.
- **Science**: adds metric cards with ranges, method and sources, tier and assumptions.
- The scenario (site, window, clock) is app state; switching detail, panels or experience never loses it.
- Note: the existing Planner/Game mode is a separate setting and is unchanged.

## Journeys
1. First-time user: Enter, tap a pin, Evaluate, Next, Next, read the sentence.
2. Engineer: Evaluate, Science, open More for Clearance and Sky path, Method for assumptions.
3. Planner: Evaluate a site, Compare with another site or date, check an example profile.

## Time
Slim dock by default (play, state, scrubber). "Speed and date" reveals speed presets, reverse, loop, next event, go-to-UTC. All times are UTC. The clock store drives every view.

## Mobile (<= 640 px)
Same logic and tokens, different presentation: the three experiences stay in the scrolling top row (40 px targets); panels are a bottom sheet; Evaluate is already sequential (one step on screen at a time); the More menu is a portal clamped to the viewport; the dock is slim. A dedicated full-screen technical view is not built (see IMPLEMENTATION_STATUS).

## Old to new mapping
14 header buttons -> 3 tabs + More. Sites + Date + Metrics -> Evaluate steps. Compare unchanged. TimeControls -> slim by default.

## Scientific wording (unchanged)
"Sun above terrain horizon", "line of sight to Earth", "Both Sun and Earth visible". Flat-horizon results always carry the geometric label. Anything missing is declared in `core/capabilities.ts`, not faked.
