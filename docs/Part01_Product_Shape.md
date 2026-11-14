# Part 1 — Product shape and UI

Status: updated after Parts 2–11 confirmed the items that were first proposed here. Items are **Locked** (confirmed by the team lead) or **Deferred** (to be decided on the day).

## Locked

- **Experience:** a gamified, data-driven 3D application. Visual style follows `Design_Language.md`.
- **Bodies in scope:** Sun, Earth and Moon only.
- **Single source of truth:** one clock feeds the ephemeris data, which drives both the 3D scene and every UI panel.
- **Renderer:** raw WebGL2. Shaders are written by Claude and Gemini.
- **UI panels:** floating, draggable panels inside the page. Pop-out windows are out of scope.
- **Camera:** one continuous zoom with smooth transitions between three scales:
  1. **System:** Sun, Earth and Moon, not to scale, clearly labelled.
  2. **Moon:** closeup sphere with landing-site pins and the day/night terminator. The user selects a site here.
  3. **Site:** first-person sky view with the local horizon and the Sun and Earth discs at their real angular sizes (with an exaggeration toggle).
- **Companion 2D view:** a small side component that shows a 2D version of what the 3D view shows. Its focus follows the 3D selection: Moon-centric when the Moon is centred, Sun-centric when the Sun is selected, Earth-centric when Earth is selected. It shows which parts of the Moon are in sunlight. Details (polar inset, smooth-sphere label, phone layout) are in Part 7.
- **Platform:** must run on a phone.
- **Scope additions over the original objective document:**
  - time remaining before sunset or Earthset
  - custom lunar coordinates
  - terrain-accurate horizons

- **Default Moon view:** neutral orientation, not tilted toward the south pole (Part 2).
- **Comparison** is a toggle on the main screen, not a separate page; details in Part 8.
- **Terrain** is shown as a skyline silhouette generated from the computed `horizon(az)` profile, not as a 3D terrain mesh (Part 7).
- **Game scoring** comes from real computed Sun/Earth windows measured against constraints, with no arbitrary ratings, XP or "best site" score (Part 8).
- **Planner / Game modes** run over the same data, so mission planners can ignore the gamification (Part 8).
- **Scoring engine first:** the game layer depends on real computed windows, so the calculation pipeline must exist before the game can run (Part 11 build order).
- **Shader contract owner:** P4 (Part 11).

## Deferred (decide on the day)

- **Closeup detail:** Option A (stylised sphere with pins, real detail only in the skyline view) or Option B (high-detail south-pole hillshade from LOLA).
- **Phone priority:** first-class (designed and tested) or best-effort. A real-phone tester has not been named (Part 11).

## Action items for this part

1. **Clock architecture.** Keep time in a store or ref that the renderer reads every frame. Panels subscribe at about 10 Hz. Do not keep per-frame time in React state. Play/pause, speed and the scrubber all drive this same clock (see Part 7).
2. **Camera path.** Define the three scales as one interpolation with a consistent Sun direction at every scale. The Moon-to-site step is a descent that cross-fades into the horizon scene.
3. **Shader contract.** Write down units, coordinate frames and uniform names before any shader is written.
4. **Phone layout.** Floating panels collapse into a bottom sheet or tabbed drawer. Touch: one-finger orbit, pinch zoom, large time-scrub control.
5. **Performance rules.** Capped pixel ratio, dynamic resolution scaling, half-resolution bloom with a fallback if float render targets are unavailable, textures at 2048–4096 px or smaller, render only when the scene changes, pause when hidden.
6. **Pitch fallback.** Record the demo so it can play over the live numbers if the venue GPU or network fails.
7. **AI disclosure.** List shader code from Claude and Gemini in the submission's AI/SI disclosure.

## Notes and risks

- A global Moon texture at phone-friendly size will blur when zoomed to a site. That is why Option A/B is a deliberate decision, not an afterthought.
- Float render targets and some extensions vary across phones. Shaders need a graceful fallback and a test on a real device.
- Sustained full-GPU shading throttles phones through heat.
- The visual layer must never be the source of truth for the numbers. Charts and metrics come from the calculation pipeline.
