# Audit — plan versus challenge and objective documents

Date: 2026-11-14 (first run 2026-11-13). Scope: `challenge-description.md`, `Project_Objective.md`, Parts 1–11.

**Implementation status: nothing is implemented.** No code, data or build exists yet. "Covered" means a Part specifies it, not that it works.

## 1. Challenge objectives

| # | Challenge objective | Covered by | Result |
|---|---|---|---|
| 1 | Interactive site selection and comparison (Apollo, CLPS, commercial, other countries, custom coordinates, side-by-side) | Parts 2, 5, 8 | Covered. Ten pins include Apollo, CLPS (IM-1, IM-2, Blue Ghost), Chang'e-4 and Artemis-region sites. |
| 2 | Date and time flexibility, lunar days and seasons | Parts 5, 8 (delay explorer) | Covered |
| 3 | Sun and Earth positions against the horizon; time before sunset or Earthset | Parts 5, 7 | Covered |
| 4 | Power and communication assessment; solar elevation prominent; sunlight duration; Earth visibility windows | Parts 6, 10 | Covered. Live readouts added to Part 6. |
| 5 | Multiple visualisation approaches | Parts 1, 7 | Covered (3D Moon scenes, skyline, 2D companion, charts). No 3D terrain mesh, by decision. |
| 6 | Temporal dynamics: animation or timeline views | Part 7 (timeline strips, scrubber, time controls) | Covered. Play, speed and step controls added. |
| 7 | Accessibility across skill levels | Parts 6, 7, 8 | Covered. Explainers and a Learn drawer added to Part 7. |

## 2. Challenge considerations

| Consideration | Covered by |
|---|---|
| Ephemeris from Horizons or pre-computed | Part 4 (SPICE, validated against Horizons) |
| LOLA topography for accurate horizons | Parts 3, 4 |
| No atmosphere, no refraction | Part 10 (no Earth formulas); Part 3 (curvature) |
| Solar elevation shown prominently | Part 6 live readouts |
| Rapid scenario comparison | Part 8 |
| Time remaining shown clearly | Part 5 |
| Extreme lunar versus terrestrial differences made apparent | Part 7 (skyline, sky path, explainers) |
| Why small changes matter | Part 2 (Shackleton pair), Part 7 (explainer 6), Part 11 (pitch) |
| Terrain elevation, libration, steep terrain | Parts 3, 4 |
| Support for science and engineering teams, schedule changes, education | Parts 8, 11 |

## 3. Requirements in `Project_Objective.md`

| Requirement | Covered by |
|---|---|
| Ten open decisions (§13) | All ten are decided: 1 Part 1, 2 Part 2, 3 Part 5, 4 Part 3, 5 Part 9, 6 Part 7, 7 Part 10, 8 Part 8, 9 Parts 2, 4, 7, 10 Parts 9, 11 |
| Guardrails (§6.4) | Part 3 (tiers and labels), Part 6 (vocabulary), Part 8 (no composite score), Part 10 (banner) |
| Finite disk, sampling and boundary precision | Parts 3, 4, 5 (upper limb, root-finding, margin) |
| Fidelity indicator | Part 2 (tier badge on every pin), Part 3 |
| Mission date shift as the anchor feature | Part 8 |
| Demo narrative and scoring strategy (§12) | Part 11 pitch |
| Submission and disclosure requirements (§1.2) | Part 11 checklist |
| Acceptance tests (§14): coordinates, time, geometry, visibility, horizon, comparison, windows, attribution, demo robustness | Parts 4, 6, 9 (tests); Parts 4, 9 (offline) |
| Acceptance test: first-time user completes the journey unaided | Part 11, build step 9 (usability test) |
| Optional export of charts and CSV (§6.3) | Not planned. Optional; not a challenge requirement. |

## 4. Gaps found on 2026-11-13 and how they were closed

| ID | Gap | Fix | Where |
|---|---|---|---|
| G1 | No headline readout of Sun and Earth elevation and azimuth | Live readouts (elevation, azimuth, clearance and state) | Part 6, Part 7 item 6 |
| G2 | No play, pause or speed control | Time controls: play/pause, five speed presets, step to next event, loop | Part 7 item 10, Part 1 |
| G3 | No explainer layer for non-experts | Six on-demand explainers and a Learn drawer | Part 7 item 11 |
| G4 | Thin commercial and CLPS coverage | Blue Ghost Mission 1 and IM-1 Odysseus added (ten pins) | Part 2 |
| G5 | No usability test | A ten-minute unaided test before the freeze | Part 11 build step 9 |

### New finding made while closing G4: DEM-edge rule

The 20 m and 80 m DEMs end at 80°S, and one degree of latitude is about 30 km. At the agreed 150 km ray range a horizon is complete only south of about 85°S. Between 80°S and 85°S, rays heading north run off the DEM. IM-2 (about 84.8°S) is nearly complete. IM-1 (80.13°S) is not, so it stays geometric until a wider DEM (the 75°S 30 m product) is validated. The rule and its consequences are written into Part 3. This also affects custom points: "terrain-aware inside 80–90°S" is complete only south of about 85°S, and partial elsewhere.

## 4b. Check against `Mistakes.md` (added 2026-11-14)

| Mistake | Covered by |
|---|---|
| Earth solar-declination equations | Part 4 (SPICE ephemeris) |
| Earth air-mass model | Part 10 (no Earth formulas) |
| Positive Sun elevation treated as sunlight | Part 3 (tiers, horizon profile), Part 6 vocabulary |
| Average illumination maps as date-specific forecasts | Part 2, Part 4 (product 69 is validation only; dated SVS visualisations as spot checks) |
| Terrestrial NOCT equations | Part 10 (ignored, stated) |
| Earth visibility called communication | Part 6 vocabulary, Part 10, Part 7 explainers |
| Resource model treated as landing safety | Part 3 (lander class is not a safety filter), Part 10 banner |
| Mixed coordinate frames | Part 2, Part 3, Part 4 (`MOON_ME`, rotation to local north) |
| Assumed values presented as NASA measurements | **Was a gap.** Fixed: NASA data / derived / assumption tags in Part 7 |
| 3D simulator before verified calculations | **Tension.** Part 11 build order puts the engine first, and a new stop rule forbids showing unvalidated data in 3D |

## 4c. Challenge Resources tab (now recorded in `Data_Source.md`)

Listed resources: Quickmap, Moon Trek, JPL Horizons. Horizons is used for validation (Part 4), and Quickmap and Moon Trek as visual cross-checks. This resolves the earlier open item about the Resources tab.

## 5. Unverified items and open decisions

### Unverified facts (must be checked before use)
- Moon Trek tile or download service (page content not retrievable); Moon texture source and licence (LROC WAC mosaic or SLDEM2015, not inspected).
- Contents of SVS 5027 and SVS 4930 (dated illumination visualisations) as spot checks.
- Event timetable: start of hacking, pitching slot, submission deadline (not from the official guide PDFs).
- Chang'e-4 coordinates and landing date; Apollo landing dates (from memory).
- IM-2 target coordinates (two sources differ slightly).
- Blue Ghost Mission 1: only the target position was found, not the final touchdown point.
- Artemis III region status (sources conflict; no coordinates found).
- Kernel time coverage; `de440s.bsp` as a substitute for `de440.bsp`.
- Horizons query syntax for a lunar surface site.
- Range-request performance against NASA's server (support was confirmed by HEAD request).
- Whether the 75°S 30 m DEM suits the DEM-edge fix, and its file size.
- Render free-tier RAM and disk; Vercel and Cloudflare Pages file limits; iOS versions needed for WebGL2.
- A representative observer height for landers.
- Colour palette tested for colour-vision deficiency.
- Whether Apollo-era mission records give an easy Sun-elevation check.
- Whether Blue Ghost's site really has Earth low in the sky and sensitive to libration.

### Values to tune
- Margins (0.25°, 0.5°, 0.05°) against PGDA product 69.
- Interpolation error at 30-minute cadence (fall back to 10 minutes if above about 0.01°).
- Sensitivity to the 150 km maximum ray range.
- The proposed time-control speed presets.

### Open decisions
- Accent colour: **decided** on 2026-11-14 (Praxis palette, red `#C1121F`, with more visible white).
- Closeup detail: Option A or B (deferred to the day).
- Phone priority and who tests on a real phone.
- Download timing (at home or at the event start).
- Frontend host: Vercel by default until limits are checked.
- Lander class presets: observer heights and panel areas must be sourced from real lander specifications (labelled "example" until then).
- Mission profile values (arbitrary starting values) to be set on the day.

### Additions agreed on 2026-11-14
- **Lander class** as a scenario parameter (observer height, panel area), not a site filter: Part 3, Part 8, Part 10.
- **Mission profiles and Find sites**, with pins recoloured by outcome and no fixed categories: Part 8, Part 7.
- **Out of scope by decision:** filtering sites by lander size or terrain suitability, and science needs such as ice or shadowed regions.

## 6. Summary

- All seven challenge objectives and all ten open decisions from the objective document are addressed by a Part. Nothing is implemented.
- The five gaps from the first audit are closed in the Parts.
- The audit found one real technical problem (the DEM-edge rule), now recorded in Part 3.
- The largest delivery risk remains scope against capacity. Part 11 contains the agreed cut order for that reason.
