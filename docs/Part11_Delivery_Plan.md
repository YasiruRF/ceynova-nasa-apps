# Part 11 — Delivery plan

Status: decided by the team lead, except the two items under **Open**. Times are not fixed because the event timetable is **unverified** (see below).

## Constraints and unverified inputs

- The event timetable comes from `archive/Project_Objective.md`, not from the official guide PDFs, which could not be read. Confirm with organisers: the start of hacking, the pitching slot on 15 November (a 10:00 AM start was mentioned), and the submission deadline (11:59 PM on 15 November was mentioned).
- Building may not be allowed before the official hacking window opens. Today is planning only.
- The scope of Parts 1–10 is large for four people over about two days. This plan therefore includes agreed cut lines. No hours estimate is given because none can be trusted.

## Roles

**Superseded by `PHASES.md` and `CeyNova_Tasks.xlsx`**, which assign every task to a person. Key changes from the table below: the geometry and power modules moved to P3, the method panel and Learn drawer to P1, the sky path plot to P3, and P1 now writes the submission text while P4 produces the demo artefact. The table is kept for context.

| Person | Owns |
|---|---|
| **P1** (electrical) | Metrics module (intervals, root-finding, events, ranges) as pure TypeScript with tests; validation against Horizons and PGDA product 69; science text and the power panel; science Q&A |
| **P2** (strong coder) | App shell, clock store, workers, panels, charts, comparison, scenario state, permalinks |
| **P3** (mechatronics) | SPICE pipeline, ephemeris files, horizon pipeline, backend, provenance, data README |
| **P4** (mechatronics) | Shader integration and 3D scenes (with AI-written shaders), skyline view, 2D companion, art direction; then pitch, slides and submission |

**Shader contract owner: P4.** The contract (units, coordinate frames, uniform names) sits between the clock store and the shaders. It is written down before any shader code is produced.

## Build order (dependencies, not clock times)

1. **Kickoff checks.** The challenge Resources tab is recorded in `Data_Source.md` (Quickmap, Moon Trek, Horizons); Horizons is used for validation (Part 4). Confirm the schedule and rules with organisers. Create the repository and the GitHub, Vercel and Render accounts.
2. **Downloads and kernel checks.** Fetch the data (`Prerequisites.md`). Read the real kernel coverage, confirm the `MOON_ME` frame, compare `de440s` with `de440`, check the Horizons syntax.
3. **First real result.** One site, one window: Sun and Earth elevation and azimuth from SPICE, matched to Horizons at two timestamps.
4. **Data core.** Global ephemeris files, horizon profiles for Shackleton rim and Peak near Shackleton, the metrics module with edge-case tests.
5. **UI core.** Timeline strips, clearance chart, metric cards, comparison and delay explorer on real data. A demoable product exists at this point.
6. **Signature views.** Skyline view, then the sky path plot.
7. **3D and game.** The zoom between scales, Moon pins, 2D companion, challenges and stars.
8. **Extras,** in the cut order below.
9. **Usability test (closes gap G5).** Before the freeze, ask one person outside the team to complete the journey unaided: pick a site, read the result, compare with a second site, and say what changed. Allow about ten minutes. Do not explain libration or any other term beforehand. Fix only what blocks the journey.
10. **Freeze, rehearse, record.** Stop building. Run the pitch end to end. Record the fallback demo. Test the deployed site in a private window and on a phone.

## Cut order (drop the first item first)

1. Lander class presets (keep a single default observer height)
2. Optional Apollo mode and other mission quick-jumps
3. Power panel and battery line
4. Permalinks and service worker
5. Sky path plot
6. 2D companion polar inset
7. Custom terrain-aware points (keep custom geometric)
8. Game challenges (keep comparison and constraints)
9. Find sites pin recolouring (keep the mission profiles and the grouped result list)
10. 3D system scale (keep the Moon scale and the site descent)

**Never cut:** correct data; the tier and fidelity labels; timelines and cards; the skyline view; the comparison and delay explorer; validation notes with stated limits.

## Pitch (5 minutes)

1. **Problem (P4):** small changes in site and date change sunlight and Earth visibility at the south pole, and current tools make comparison hard.
2. **Zoom in:** system to Moon to the Shackleton pair, with tier badges visible.
3. **Evidence:** the skyline and timeline for the first site.
4. **The change:** compare with Peak near Shackleton, then drag the delay explorer across a year.
5. **Verdict language:** a constraint challenge result (Confirmed / Possible / Fail) with the margin shown.
6. **Credibility (P1/P3):** the NASA data used, validation against Horizons and PGDA product 69, stated limits.
7. **Impact (P4):** accessible to planners, educators and the public.

**Q&A to rehearse:** why these sites; which NASA datasets; is terrain really included; what is the margin; is line of sight a communication link; how was it validated; what did AI write and how was it checked.

## Submission checklist (from `archive/Project_Objective.md`)

- 50–200 word project summary
- One public demo link: at most 7 slides or a 30-second video (English subtitles if needed), no login required
- Project details: what it does, how it works, benefits, tools
- Cited NASA data actually used: LOLA DEMs, NAIF DE440s kernels, JPL Horizons (validation), PGDA product 69 (validation)
- AI/SI disclosure, including shader code from Claude and Gemini
- No generated NASA logos; no names, voices or likenesses of minors
- Proof of submission, sent hours before the deadline

## Stop rules

- **Validate before you show (from `Mistakes.md`):** 3D and shader work can proceed in parallel against a mock clock, but no scene or chart is presented as real data until the first real result (build step 3) has matched Horizons. A convincing picture of unverified numbers is the failure to avoid.
- **No first real result when expected:** everyone helps P3 until one exists.
- **Deployment breaks:** revert to the last tagged build. Never debug on stage.
- **Numbers disagree with Horizons:** show the honest discrepancy. Never tune results to match.
- **No event in the window:** say so. Never invent one.

## Delivery risks

- The 2.7 GB DEM download on venue wifi.
- Shader work needs a real phone for testing.
- Scope exceeds capacity. The cut order exists for this.

## Open

- **Download timing:** at home before the event, or at the start of the event. Not yet decided.
- **Real-phone tester:** no one has been named.
