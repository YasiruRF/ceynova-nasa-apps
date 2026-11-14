# Part 7 — Visualisations

Status: decided by the team lead. Every element reads the same clock, ephemeris and horizon profile, so no visual can disagree with the numbers.

## Inventory

| # | Element | What it shows | Reads |
|---|---|---|---|
| 1 | 3D scene, three scales | System, Moon (pins with tier badges and terminator; pins recoloured by Find sites outcome, see Part 8) and site, as in Part 1 | clock, ephemeris, intervals |
| 2 | Site sky view (first person) | Skyline silhouette from the horizon profile; Sun and Earth discs at real angular size (with an exaggeration toggle); a thin translucent band along the skyline for the marginal zone; a partly hidden Earth is clipped by the same skyline the numbers use | horizon profile, ephemeris |
| 3 | Timeline strips | Rows for Sun, Earth and "both", coloured clear / marginal (hatched) / blocked; scrubber is the global clock; markers for sunrise, sunset, Earthrise, Earthset | intervals |
| 4 | Clearance chart | Elevation minus the horizon at that azimuth, for Sun and Earth, with a zero line and a shaded margin band | ephemeris, horizon |
| 5 | Sky path plot | Azimuth-elevation diagram with the horizon profile filled and the Sun and Earth tracks across the window (shows libration as Earth's wobble) | ephemeris, horizon |
| 6 | Metric cards and live readouts | The Part 6 numbers, led by the cautious value, ranges on demand; prominent time-remaining chip; live Sun and Earth elevation, azimuth and clearance | intervals, ephemeris |
| 7 | 2D companion | Moon-, Sun- or Earth-centric view with a polar inset and the smooth-sphere label (see Part 1) | clock, ephemeris |
| 8 | Compare view | Aligned timelines for two scenarios plus difference chips (see Part 8) | two interval sets |
| 9 | Method and sources panel | Tier, DEM resolution, kernel names, margins, assumptions, limits | provenance |
| 10 | Time controls | Play/pause, speed selector, step to the next event, optional loop within the window; all drive the same clock as the scrubber | clock |
| 11 | Explainers | Short on-demand explanations tied to the current view (see below) | clock, readouts |

### Time controls (closes gap G2)

- Play and pause the simulated clock.
- Speed presets in simulated time per real second: 1 minute, 10 minutes, 1 hour, 6 hours, 1 day. These values are a proposal and can be tuned on screen.
- "Step to next event" uses the jump-to events from Part 5.
- Optional loop within the chosen mission window.
- The speed and the playing state are shown on screen, so a recording or a screenshot is unambiguous.
- Dragging the scrubber pauses playback.

### Explainers (closes gap G3)

Short contextual notes, opened from a small "?" chip next to the thing they explain, and gathered in a "Learn" drawer. Each is at most about 60 words, starts with a plain sentence before any technical term, and where useful fills in the current state (for example "Right now the Sun is 0.8° above the local horizon…"). P1 writes them for accuracy and P4 reviews them for plain language.

1. Why the Sun stays so low at the south pole.
2. What libration is, and why Earth appears to wobble.
3. What the horizon profile is, and why terrain matters.
4. What clear, marginal and blocked mean.
5. Why line of sight to Earth is not a communication link.
6. Why a small shift in site or date can change everything (the Shackleton pair).

These satisfy the challenge's request to make lunar and terrestrial differences apparent and to help users understand why small changes matter.

## Decisions

1. **Charts are drawn on Canvas 2D with no chart library.** Three drawing routines are needed (strips, line chart, sky path). A library adds weight on a phone and fights the design language. A cached chart layer sits under a cheap cursor layer, so scrubbing redraws only the cursor.
2. **Data palette** (separate from the brand accent):
   - Sun: amber. Earth: cyan. Both: white. Blocked: dark grey.
   - Marginal is hatched in the body's colour, so meaning does not depend on colour alone.
   - The brand accent is the Praxis red `#C1121F` (decided), reserved for alerts and the time-remaining chip. Text and labels use the more visible white from `Design_Language.md`.
   - **Source labelling (from `Mistakes.md`):** every number and chart carries a small tag saying whether it is **NASA data**, **derived** (computed by CeyNova from NASA data) or an **assumption** (for example the margin, observer height, panel efficiency, or an example profile). The method panel lists which is which. Assumptions are never presented as NASA measurements.
   - **Unverified:** these exact values have not been tested with a colour-vision-deficiency simulator. Test them.
3. **Every chart has a text alternative:** a toggle shows the same data as a table, and each chart carries a one-line summary for screen readers.
4. **The skyline view is the signature piece.** The horizon profile is a 720-value texture sampled in the fragment shader, so the 3D look and the validated numbers are the same data.
5. **The sky path plot is included.** It is not in the challenge text, but it is the standard planner's diagram and shows both tracks across a whole window.

## Suggested build order (a sequence, not a gate)

1. Timeline strips, clearance chart, metric cards (the data core).
2. Skyline view and sky path plot.
3. 2D companion.
4. 3D scales and the zoom.

## Phone

- The timeline is full-width at the bottom and scrubs by touch.
- Other elements become tabs in a drawer.
- The sky view can go full-screen.
- Charts must be readable at 360 px width. The sky path plot moves to a tab and is not shrunk.

## Risks

- Eleven elements is a lot for one event. Items 3, 4, 6 and 10 are the minimum for a working story.
- The marginal band on the skyline adds visual cost and may clutter. Check it visually.
- The real horizon profile from the 20 m DEM may be jagged at 0.5° steps. **Seen in T1.6** (`pipeline/reports/horizon_files.md`, `horizon_profiles.svg`): for the four terrain-aware sites the largest step between neighbouring 0.5° azimuths is 0.12° to 0.20° and the 99th percentile is 0.10° to 0.18°, so the skyline is smooth at this step. One site sits on a steep rim, where the horizon moves by up to 0.75° if a cell is read nearest-cell instead of interpolated; that is a margin question for T6.1, not jaggedness.
