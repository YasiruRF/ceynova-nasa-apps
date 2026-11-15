# PHASES — task list, working rules and open items

This is the working plan. It has no dates or times. The same tasks, with status columns, are in `CeyNova_Tasks.xlsx`; both are generated from one list, so they match.

Read first: `README.md` (index), `CONTRACTS.md` (formats every module must follow), then the spec files named in each task. Before building, read `Mistakes.md`.

## People

| ID | Role | Notes |
|---|---|---|
| P1 | Science, metrics and submission | Electrical engineering student. Owns the TypeScript metrics maths, validation, explainer text, usability test and the submission text. |
| P2 | Web app and integration | Mechatronics, strongest coder. Owns the app shell, clock store, workers, 2D charts, panels' behaviour, comparison and deployment. |
| P3 | Data pipeline and backend | Mechatronics. Owns SPICE, ephemeris files, horizon engine, site catalogue, backend and data provenance. |
| P4 | UI/UX and shader engine (you) | Owns design tokens and CSS, the WebGL2 renderer and shaders, all 3D scenes, the site sky view, the 2D companion, phone layout and the demo artefact. |

## Gates

- **G1, first real result (T1.2):** SPICE Sun and Earth directions for one site match Horizons at two timestamps. Until G1 passes, no scene or chart is shown as real data. 3D and shader work may proceed in parallel against a mock clock.
- **G2, demoable product (end of Phase 3):** pick a site, read the timeline and cards on real data, compare with a second site, and see what changed.
- **Freeze (T6.7):** after it, only confirmed important bug fixes are merged.

## Working rules for every task

1. **One task, one branch:** `task/<ID>-short-name`, for example `task/T1.5-horizon-engine`.
2. **Commit messages:** `<ID>: summary in the imperative` on the first line. Explain why in the body. Add a trailer naming the AI tool used, for example `AI-Assisted: claude`, `AI-Assisted: gemini`, `AI-Assisted: codex` or `AI-Assisted: none`. These trailers are how the AI/SI disclosure (T7.2) is compiled, so they must be accurate.
3. **Pull requests:** small, one task each, written with the template in `.github/pull_request_template.md` (see `CONTRIBUTING.md` section 5). Tests must pass. After T0.1, merge to `main` only through a pull request. The team lead (P4) merges, as a merge commit so the small commits stay visible. Agents never merge.
3b. **Tracking:** after every commit run `python tools/update_task.py <ID> --log-only --note "..."` and commit the log line with it. Update the spreadsheet status with the same script when you start, when blocked, and when you open the pull request. Details: `CONTRIBUTING.md` section 4 and `CLAUDE.md` section 5.
4. **Never commit:** `data/kernels/`, `data/dem/`, `data/validation/`, `.env`, `node_modules/`, `.venv/`, build output, or any secret. Generated ephemeris and horizon files are committed only if small enough (see T5.7).
5. **Contracts:** do not change `CONTRACTS.md` to fit your code. If a contract is wrong or missing something, stop and ask the owner named in `CONTRACTS.md`. The change goes in a pull request of its own.
6. **Honesty:** every number is tagged NASA data, derived or assumption. Unverified facts stay marked unverified. Never invent data, sources or coordinates. Never present flat-horizon results as terrain-aware.
7. **Fixed vocabulary:** "Sun above terrain horizon", "line of sight to Earth", "Both Sun and Earth visible". Never "sunlit", "power available" or "communication".
8. **Definition of done:** the acceptance line is met, tests are written and pass, the code follows `CONTRACTS.md`, assumptions and sources are recorded, and a reviewer has merged it.

## Prompt template for your AI agent

> You are implementing task `<ID>` of the CeyNova project. Read `docs/README.md`, `docs/CONTRACTS.md`, `docs/Mistakes.md`, and the spec files listed for the task. Implement only this task. Follow `CONTRACTS.md` exactly; if it conflicts with the task, stop and report the conflict instead of choosing. Write the tests named in the acceptance line. Do not invent data, coordinates, sources or numbers; if something is unknown, mark it unverified and say so. Do not read or print any secret. Make small commits on branch `task/<ID>-name`, with the commit-message format and the `AI-Assisted` trailer from `docs/PHASES.md`. At the end, summarise what you did, what you could not verify, and what to check by hand.

## Cut order

If the work falls behind, drop in this order (task cut numbers are in the tables). Never cut: correct data, tier and fidelity labels, timelines and cards, the skyline view, the comparison and delay explorer, and validation notes with stated limits.

| Cut | Feature |
|---|---|
| 1 | Lander class presets |
| 2 | Apollo mode and other quick-jumps |
| 3 | Power panel and battery line |
| 4 | Permalinks and service worker |
| 5 | Sky path plot |
| 6 | 2D companion polar inset |
| 7 | Custom terrain-aware points (keep custom geometric) |
| 8 | Game challenges (keep comparison and constraints) |
| 9 | Find sites pin recolouring (keep profiles and grouped list) |
| 10 | 3D system scale (keep Moon scale and site descent) |

## Phase 0 — Setup

Repository, accounts, downloads, scaffolds. Nothing here depends on the science.

### T0.1 — Initialise repository and scaffold

**Owner:** P2 · **Depends on:** none · Core · **Specs:** Part09; API_KEYS

- **Do:** Run git init. Create folders web/, pipeline/, backend/, data/, docs/. Add .gitignore (data/kernels, data/dem, data/validation, data/ephemeris if large, .env, node_modules, .venv, __pycache__, dist). Add .env.example from API_KEYS.md section 3. Push to GitHub and add all four people.
- **Deliverable:** Repository on GitHub with the folder layout, .gitignore, .env.example, and docs/ copied in.
- **Done when:** A fresh clone contains no kernels, DEMs or secrets. All four people can push branches.

### T0.2 — Python environment and downloads

**Owner:** P3 · **Depends on:** T0.1 · Core · **Specs:** Prerequisites

- **Do:** Create .venv and install the packages in Prerequisites.md. Download kernels, both DEMs and the validation rasters. Check every file size against the table. Write data/README.md with retrieval date and sizes.
- **Deliverable:** Working .venv, populated data/kernels, data/dem, data/validation, data/README.md.
- **Done when:** The stat size check in Prerequisites.md section 5 matches exactly. Any pip build failure is reported, not worked around by installing system build tools.

### T0.3 — Event admin and accounts

**Owner:** P1 · **Depends on:** none · Core · **Specs:** Part11; API_KEYS

- **Do:** Confirm with organisers: start of hacking, pitch slot, submission deadline, and whether building before the start is allowed. Create the Vercel and Render accounts (GitHub integration, no tokens). Check free-tier limits.
- **Deliverable:** A short Event facts table added to docs/README.md and the two accounts ready.
- **Done when:** Every event time is marked confirmed with the source (organiser name or document). Hosting limits recorded.

### T0.4 — Design tokens and fonts

**Owner:** P4 · **Depends on:** none · Core · **Specs:** Design_Language; Part07

- **Do:** Create web/src/ui/tokens.css from Design_Language.md: Praxis palette with red #C1121F, the more visible whites, type scale, easing cubic-bezier(.16,1,.3,1), data palette (amber Sun, cyan Earth, white both, dark grey blocked). Self-host Inter 200-500 and JetBrains Mono 400 (woff2 plus licence files).
- **Deliverable:** tokens.css and /fonts, plus a one-page contrast table.
- **Done when:** No text a user must read is below 62 percent white. Data labels are at least 78 percent. Colour-vision simulation of the data palette checked and noted.

### T0.5 — WebGL2 harness

**Owner:** P4 · **Depends on:** none · Core · **Specs:** Part01; CONTRACTS section 8

- **Do:** Create web/src/gl/ with canvas and context creation, extension checks (EXT_color_buffer_float, EXT_color_buffer_half_float, OES_texture_float_linear), render-on-demand loop, device pixel ratio cap, dynamic resolution scaler, pause when hidden, FPS counter, and a clear notice when WebGL2 is missing.
- **Deliverable:** gl/context.ts, gl/loop.ts, gl/quality.ts, a demo page drawing a black canvas.
- **Done when:** Runs on a desktop and on a real phone. With WebGL2 disabled the page shows the notice and the rest of the app still loads.

### T0.6 — Web scaffold

**Owner:** P2 · **Depends on:** T0.1 · Core · **Specs:** Part09; CONTRACTS section 6

- **Do:** Create the Vite React TypeScript app in web/. Add Vitest. Create web/src/{core,data,ui,gl,worker}. Put the types from CONTRACTS section 6 in core/types.ts and margins in core/config.ts. Self-hosted fonts load from T0.4. Vite reads .env from web/ by default, but the shared .env.example is at the repository root: set envDir: '..' in web/vite.config.ts (or copy the VITE_ lines into web/.env) and record the choice in web/README.md.
- **Deliverable:** Running app shell with test runner and the shared types.
- **Done when:** npm run build and npm test both pass on a fresh clone. With a .env copied from .env.example, import.meta.env.VITE_BACKEND_URL has the expected value in the running app (check once in the browser console, then remove the check).

### T0.7 — Team progress page

**Owner:** P4 · **Depends on:** T0.1 · Optional · **Specs:** Design_Language; CONTRACTS section 5

- **Do:** Write tools/build_progress.py. It reads docs/CeyNova_Tasks.xlsx and data/sites.json and writes one self-contained page, dist/progress.html (inline CSS and SVG, no libraries, no network requests, no fonts or images fetched). The page shows the path from data to the finished app, one stage per phase, each lit by its share of tasks Done; the catalogue sites on a south-pole map with their tier label; and a count of Done tasks per person (P1 to P4). Every number is read from the two files, never typed in.
- **Deliverable:** tools/build_progress.py, tools/test_build_progress.py, and the generated dist/progress.html (generated, not committed).
- **Done when:** Running python tools/build_progress.py creates the page and it opens from a file with no console errors. A test checks that the counts on the page equal the tracker's and that the site count equals sites.json. A test checks that the page contains none of the banned words in CLAUDE.md section 4 and that every plotted site shows its tier. The tests skip themselves if the tracker or sites.json is absent.

### T0.8 — Host the team progress page on Vercel

**Owner:** P4 · **Depends on:** T0.7 · Optional · **Specs:** Part09

- **Do:** Run python tools/build_progress.py --out web/public/progress.html and commit the file, so the Vercel site serves it at /progress.html. Add a test in tools/test_build_progress.py that warns (does not fail) when the task counts in the committed page differ from the tracker. Add one line to CONTRIBUTING.md telling people to regenerate the page in any pull request that changes the tracker.
- **Deliverable:** web/public/progress.html, the staleness test, and the CONTRIBUTING.md line.
- **Done when:** npm run build creates web/dist/progress.html. The Vercel preview of the pull request serves /progress.html (checked by hand). The staleness test warns on an out-of-date page and skips itself if the page is absent.

### T0.9 — Documentation and tracker audit

**Owner:** P4 · **Depends on:** T0.8 · Core · **Specs:** README; PHASES; CONTRACTS

- **Do:** Audit the repository against the docs. Bring the tracker statuses in line with merged pull requests, correct stale statements in the README files, Part09 and the open-items tables, record the T1.7 deferral, and fix the backend test requirements. Contracts are reported, not edited.
- **Deliverable:** the corrected documents, the updated tracker and progress page, and an audit report in the pull request.
- **Done when:** python tools/check_plan.py passes, no document says the project is unbuilt or not a git repository, every merged task shows Done in the tracker, and the web, pipeline, tools and backend tests pass.


## Phase 1 — Data foundation

First real result (Gate G1), ephemeris files, site catalogue, horizon engine, backend skeleton.

### T1.1 — Kernel check

**Owner:** P3 · **Depends on:** T0.2 · Core · **Specs:** Part04; CONTRACTS section 2

- **Do:** Write a meta-kernel. Load de440s.bsp, moon_pa_de440_200625.bpc, moon_de440_250416.tf, moon_assoc_me.tf, naif0012.tls and pck00011.tpc. Read the real time coverage with spkcov and pckcov and record the intersection. Confirm MOON_ME resolves. If de440.bsp is present, compare Sun and Earth positions from both files at 100 epochs.
- **Deliverable:** pipeline/reports/kernel_check.md and pipeline/meta.tm.
- **Done when:** Report states the coverage start and end in UTC, the MOON_ME check result, and the de440s versus de440 difference, or that de440 was not compared.

### T1.2 — First real result (Gate G1)

**Owner:** P3 · **Depends on:** T1.1 · Core · **Specs:** Part04; CONTRACTS section 1

- **Do:** Pick one representative point in the Shackleton rim region from the PGDA 5 m tile (Site04) and record how it was chosen. Compute Sun and Earth azimuth, elevation and angular radius at two UTC timestamps using the formulas in CONTRACTS section 1. Compare each with JPL Horizons (confirm the query syntax from the Horizons API documentation first). Settle the open question about the LT+S correction in a rotating frame.
- **Deliverable:** pipeline/reports/first_result.md with a table of SPICE versus Horizons.
- **Done when:** Differences are reported in degrees. Investigate any difference above 0.05 degrees (a starting threshold) and explain it. G1: no scene or chart is shown as real data before this passes.

### T1.3 — Ephemeris generator

**Owner:** P3 · **Depends on:** T1.2 · Core · **Specs:** Part04; Part05; CONTRACTS section 2

- **Do:** Write pipeline/ephemeris/generate.py to produce data/ephemeris/<year>.bin exactly as in CONTRACTS section 2 (7 float32 per sample, 1800 s step, two-sample padding each side). Generate 2024-2034 first. Also write tests/fixtures/ephemeris_golden.json: 20 epochs, with direct SPICE azimuth, elevation and angular radius for three sites.
- **Deliverable:** data/ephemeris/2024.bin to 2034.bin and the golden fixture.
- **Done when:** A Python test reads a file back and matches SPICE at sample times. Catmull-Rom interpolation error against direct SPICE is below 0.01 degrees for the curated sites, otherwise switch to a 600 s step and say so.

### T1.4 — Site catalogue

**Owner:** P3 · **Depends on:** T1.2 · Core · **Specs:** Part02; CONTRACTS section 3

- **Do:** Create data/sites.json with the ten curated sites. Read the hero-site points from the PGDA tiles (Site04, Site07, Site23). Use LROC for IM-2 and IM-1 and Blue Ghost (target), NSSDC for Apollo 11, 15 and 17. Source and verify Chang'e-4 coordinates and landing date. Set coord_kind and verified honestly.
- **Deliverable:** data/sites.json.
- **Done when:** Every site has a source URL, coord_kind and a note. verified is true only after P1 has independently checked the coordinates against the source.

### T1.5 — Horizon engine

**Owner:** P3 · **Depends on:** T0.2 · Core · **Specs:** Part03; CONTRACTS section 4

- **Do:** Write pipeline/horizon/horizon.py using the algorithm in CONTRACTS section 4 (great-circle ray march, exact spherical elevation formula, curvature, invalid rays at the DEM edge) with numba. Read DEM windows with rasterio. Make it importable by the backend.
- **Deliverable:** pipeline/horizon/horizon.py and unit tests.
- **Done when:** All four tests in CONTRACTS section 4 pass (flat DEM, isolated peak at several longitudes, uniform slope, DEM edge).

### T1.6 — Horizon files for terrain-aware sites

**Owner:** P3 · **Depends on:** T1.5; T1.4 · Core · **Specs:** Part03; CONTRACTS section 4

- **Do:** Generate data/horizon/<site>_<class>.json for Shackleton rim, Peak near Shackleton, Malapert massif and IM-2 using the 20 m DEM. Start with the medium class at the default height of 2 m. Add the other classes when T1.8 delivers heights.
- **Deliverable:** Horizon files in the CONTRACTS section 4 format.
- **Done when:** Each file validates against the format. Profiles are plotted and checked for plausibility. Any invalid azimuths are listed in the file, not filled.

### T1.7 — Backend skeleton and deploy

**Owner:** P4 · **Depends on:** T1.5 · Cut order: 7 · **Specs:** Part03; Part04; CONTRACTS section 5; API_KEYS

- **Do:** Create backend/ with FastAPI: GET /horizon and GET /health per CONTRACTS section 5, using the 80 m DEM, LRU cache, CORS from ALLOWED_ORIGINS, error codes. Add a Dockerfile. Deploy to Render. Check free-tier RAM and disk before choosing how the DEM is stored.
- **Deliverable:** Deployed service URL, backend/README.md.
- **Done when:** A remote /horizon call for a south-pole point returns a valid profile. A point north of -80 degrees returns outside_dem. /health works.
- **Status note:** Part 1 (the `/health` stub with CORS, PR #3) is merged. Part 2 (`/horizon`, Dockerfile, Render deploy) is deferred to the very end by the team lead (cut order 7); the tracker shows Blocked. The frontend falls back to the geometric horizon without it.

### T1.8 — Lander class presets

**Owner:** P1 · **Depends on:** none · Cut order: 1 · **Specs:** Part03; Part10

- **Do:** Find real lander specifications (height of the main antenna or sensor mast, solar array area) for small, medium and large examples. Cite each. If a figure cannot be sourced, keep the value and label it example.
- **Deliverable:** data/lander_classes.json with a source or an explicit example flag for every value.
- **Done when:** No value is presented as sourced without a citation.

### T1.9 — Horizons validation harness

**Owner:** P1 · **Depends on:** T1.2; T1.4 · Core · **Specs:** Part04; Part11

- **Do:** Reuse the verified Horizons query from T1.2. Build pipeline/validation/horizons_compare.py to compare SPICE and Horizons at two timestamps for each terrain-aware site and for Apollo 11. Output a markdown table.
- **Deliverable:** pipeline/validation/horizons_table.md.
- **Done when:** The table lists timestamp, quantity, SPICE value, Horizons value and difference. Large differences are explained, never tuned away.


## Phase 2 — Engine

TypeScript core: ephemeris sampler, geometry, visibility, metrics, scoring, clock store.

### T2.1 — Ephemeris loader and sampler

**Owner:** P2 · **Depends on:** T0.6; T1.3 · Core · **Specs:** CONTRACTS sections 2 and 6

- **Do:** Implement core/ephemeris.ts: parse the binary format, cache per year, load the neighbouring year when needed, and sampleAt(tMs) with Catmull-Rom and a re-normalised Sun unit vector.
- **Deliverable:** core/ephemeris.ts and tests.
- **Done when:** Matches the golden fixture from T1.3 within 0.0001 degrees. Works across a year boundary.

### T2.2 — Geometry module

**Owner:** P3 · **Depends on:** T0.6; T1.3 · Core · **Specs:** CONTRACTS section 1

- **Do:** Implement core/geometry.ts: site frame, topocentric azimuth, elevation, distance and angular radius for Sun and Earth, including parallax. Follow CONTRACTS section 1 exactly.
- **Deliverable:** core/geometry.ts and tests.
- **Done when:** Matches the golden fixture within 0.001 degrees for all three fixture sites.

### T2.3 — Visibility and intervals

**Owner:** P1 · **Depends on:** T2.2; T1.6 · Core · **Specs:** Part03; Part06; CONTRACTS sections 1 and 6

- **Do:** Implement core/visibility.ts: clearance, three-state classification with margins from core/config.ts, disk fraction, and intervals() using bracketing plus bisection to 1 second. Handle window edges, always-above, always-below and data gaps.
- **Deliverable:** core/visibility.ts and tests.
- **Done when:** Tests cover always above, always below, crossing, a data gap, and an interval cut by the window edge. No result depends on the sampling grid.

### T2.4 — Metrics and events

**Owner:** P1 · **Depends on:** T2.3 · Core · **Specs:** Part06; Part05

- **Do:** Implement core/metrics.ts (visible fraction range, longest visibility, longest outage, outage count, both and neither, longest both and neither) and core/events.ts (next rise and set as ranges, or null when no transition is found within the search limit).
- **Deliverable:** core/metrics.ts, core/events.ts and tests.
- **Done when:** Cautious and optimistic ranges are derived from the same intervals and are self-consistent. The no-transition case never invents an event.

### T2.5 — Clock store and worker

**Owner:** P2 · **Depends on:** T0.6; T2.1 · Core · **Specs:** Part01; Part05; CONTRACTS section 7

- **Do:** Implement core/clock.ts as an external store (useSyncExternalStore), subscribe and subscribeFrame, play, pause, speed presets, scrubber, step to next event, loop. Add a Web Worker that computes intervals for the window and lazy-loads ephemeris years.
- **Deliverable:** core/clock.ts, worker/, and a hook for panels.
- **Done when:** Scrubbing and playback run at 60 fps and React panels re-render at about 10 Hz or less. Verified with the browser profiler.

### T2.6 — Constraints, profiles and scoring

**Owner:** P1 · **Depends on:** T2.4 · Core · **Specs:** Part08

- **Do:** Implement core/scoring.ts: constraints, the four example mission profiles (arbitrary starting values, labelled example), evaluate() returning Confirmed, Possible or Fail from the cautious and optimistic ends, and delayExplorer() using interval overlap queries over a year.
- **Deliverable:** core/scoring.ts and tests.
- **Done when:** Confirmed means the cautious bound passes, Possible means only the optimistic bound passes. No metric outside Part 6 is used.

### T2.7 — Power module

**Owner:** P3 · **Depends on:** T2.2 · Cut order: 3 · **Specs:** Part10

- **Do:** Implement core/power.ts: irradiance scaled by the inverse square of the Sun distance (base about 1361 W/m2, cite the NASA page), the four orientation presets, cautious and optimistic energy per m2, and the battery line.
- **Deliverable:** core/power.ts and tests.
- **Done when:** Reproduces the check in Part10 (about 9.5 W horizontal and about 272 W Sun-pointed at 2 degrees, 1 m2, 20 percent, 1360 W/m2).


## Phase 3 — UI core

Design system and the data views. A demoable product exists at the end of this phase (Gate G2).

### T3.0 — Mock science layer

**Owner:** P4 · **Depends on:** T0.6 · Core · **Specs:** CONTRACTS section 6; Part06; Part08

- **Do:** Build web/src/mock/: a deterministic stand-in for core/visibility, metrics, events and scoring (T2.3, T2.4, T2.6) with the function shapes of CONTRACTS section 6, driven by a synthetic clearance curve, so UI tasks can be built before the science lands. Add a MockBadge component. Every panel that shows a mock number must show the badge. The layer is deleted when T2.3, T2.4 and T2.6 are Done.
- **Deliverable:** web/src/mock/ with tests, and ui/components/MockBadge.
- **Done when:** Mock intervals, metrics and outcomes are deterministic and self-consistent (ranges come from the same intervals). Nothing in src/core imports the mock layer. The badge text says Mock data.

### T3.1 — Design system components

**Owner:** P4 · **Depends on:** T0.4 · Core · **Specs:** Design_Language; Part07

- **Do:** Build the CSS components: floating panel chrome, chips, metric cards, tags for NASA data, derived and assumption, the hatch pattern for marginal, HUD text, the red alert and time-remaining chip. Provide a component gallery page.
- **Deliverable:** web/src/ui/components/ and a gallery page.
- **Done when:** All text meets the white levels in Design_Language.md. Marginal is distinguishable without colour.

### T3.2 — Floating panel manager

**Owner:** P4 · **Depends on:** T0.6; T3.1 · Core · **Specs:** Part01; Part07

- **Do:** Implement draggable, collapsible, z-ordered panels, and at 640 px width and below turn them into a bottom sheet or tabbed drawer.
- **Deliverable:** ui/PanelManager and hook.
- **Done when:** Works with touch and mouse. Panels never trap the scrubber.

### T3.3 — Timeline strips and scrubber

**Owner:** P4 · **Depends on:** T2.5; T2.4; T3.1 · Core · **Specs:** Part07

- **Do:** Canvas 2D rows for Sun, Earth and both, coloured clear, hatched marginal, dark blocked. A cached chart layer under a cursor layer so scrubbing redraws only the cursor. Event markers. Scrubber drives the clock.
- **Deliverable:** ui/Timeline.
- **Done when:** Readable at 360 px width. Scrubbing redraws only the cursor layer.

### T3.4 — Clearance chart

**Owner:** P4 · **Depends on:** T2.3; T3.1 · Core · **Specs:** Part07

- **Do:** Canvas 2D chart of clearance for Sun and Earth with a zero line and a shaded margin band.
- **Deliverable:** ui/ClearanceChart.
- **Done when:** Zero crossings line up exactly with the interval boundaries in the timeline.

### T3.5 — Metric cards, readouts, time-remaining chip

**Owner:** P4 · **Depends on:** T2.4; T3.1 · Core · **Specs:** Part06; Part07

- **Do:** Cards for the Part 6 metrics led by the cautious value with ranges on demand. Live readouts of Sun and Earth elevation, azimuth, clearance and state. The prominent time-remaining chip in the red accent. Source tags on every number.
- **Deliverable:** ui/MetricCards, ui/Readouts, ui/TimeRemaining.
- **Done when:** Fixed vocabulary from Part 6 only. No sunlit, power available or communication wording.

### T3.6 — Time controls

**Owner:** P4 · **Depends on:** T2.5; T3.1 · Core · **Specs:** Part07

- **Do:** Play and pause, speed presets (1 minute, 10 minutes, 1 hour, 6 hours, 1 day per real second), step to next event, loop, visible playing state and speed. Also: reverse playback, go to a UTC date and time, Live (follow the real clock), and a past, now or future chip with the NASA data source tag.
- **Deliverable:** ui/TimeControls.
- **Done when:** Dragging the scrubber pauses playback. The speed is always shown on screen.

### T3.7 — Scenarios and compare view

**Owner:** P4 · **Depends on:** T2.4; T3.3 · Core · **Specs:** Part08

- **Do:** Scenario state (site, start, duration, lander class). A and B scenarios aligned by elapsed time. Difference chips generated from templates with computed values only. Fidelity-mismatch warning. Constraint pass or fail.
- **Deliverable:** ui/Compare and core/scenario.
- **Done when:** Chips never say better or best and show cautious values first. A warning appears when tiers differ.

### T3.8 — Delay explorer strip

**Owner:** P4 · **Depends on:** T2.6; T3.7 · Core · **Specs:** Part08

- **Do:** A strip across a year showing the cautious Sun fraction and longest darkness for every start date. Dragging it changes scenario B's start.
- **Deliverable:** ui/DelayExplorer.
- **Done when:** Computed from precomputed intervals, not from 365 separate simulations.

### T3.9 — Site picker and custom coordinates

**Owner:** P4 · **Depends on:** T0.6; T1.4; T3.1 · Core · **Specs:** Part02; Part05; CONTRACTS section 5

- **Do:** Site list with tier badges. Custom lat and lon input (east-positive, paste support, pole warning within 0.05 degrees of a pole). For custom points inside the DEM call the backend, otherwise geometric. On any failure fall back to geometric with a visible label.
- **Deliverable:** ui/SitePicker, data/backendClient.
- **Done when:** The tier badge always matches what was actually computed. A stopped backend never breaks the page.

### T3.10 — Method and sources panel

**Owner:** P4 · **Depends on:** T3.1 · Core · **Specs:** Part07; Part04

- **Do:** Panel listing tier, DEM resolution, kernel names, margins, assumptions and limits, the Horizons validation table, and a text-alternative data table for every chart.
- **Deliverable:** ui/MethodPanel and data-table toggles.
- **Done when:** Every chart has a one-line summary and a table view. Every assumption is tagged assumption.


## Phase 4 — Signature views and 3D

Shaders, site sky view, Moon and system scenes, 2D companion, phone pass.

### T4.1 — Sphere shader pipeline

**Owner:** P4 · **Depends on:** T0.5 · Core · **Specs:** CONTRACTS section 8; Design_Language

- **Do:** Write the Moon, Earth and Sun sphere shaders lit by uSunDir, plus bloom with half-resolution fallback, ACES tone mapping and optional grain. Write them to the uniform contract in CONTRACTS section 8. Apply the quality and dynamic resolution rules.
- **Deliverable:** gl/shaders/ and gl/post/.
- **Done when:** Matches the contract uniform names. Holds frame rate on the weakest target device.

### T4.2 — Site sky view

**Owner:** P4 · **Depends on:** T4.1; T1.6 · Core · **Specs:** Part03; Part07; CONTRACTS section 8

- **Do:** First-person site view: skyline silhouette from the horizon texture (RG16F), Sun and Earth discs at true angular size with an exaggeration toggle, the thin marginal band along the skyline, a hatched no-data band where valid is 0, and compass ticks.
- **Deliverable:** gl/scenes/site.ts and shader.
- **Done when:** A body partly behind the skyline is clipped by the same profile the numbers use. Geometric sites show a flat horizon labelled geometric.

### T4.3 — Moon-scale scene

**Owner:** P4 · **Depends on:** T4.1; T1.4 · Core · **Specs:** Part01; Part02

- **Do:** Moon sphere with site pins and tier badges, the day and night terminator from uSunDir, a neutral default view, selection by tap or click. Integrate the chosen Moon texture and credit it.
- **Deliverable:** gl/scenes/moon.ts.
- **Done when:** The terminator matches the Sun direction from the clock. The pin set matches sites.json.

### T4.4 — System-scale scene and camera path

**Owner:** P4 · **Depends on:** T4.3 · Cut order: 10 · **Specs:** Part01; CONTRACTS section 8

- **Do:** True-scale Moon and Earth scene (the Sun is too far to fit, so its direction is shown) with a visible label. One continuous camera path system to Moon to site, with a descent that cross-fades into the sky view. Keep the Sun direction consistent across scales.
- **Deliverable:** gl/scenes/system.ts and gl/camera.ts.
- **Done when:** The transitions are continuous and the lighting direction never jumps.

### T4.5 — Sky path plot

**Owner:** P3 · **Depends on:** T2.3; T3.1 · Cut order: 5 · **Specs:** Part07

- **Do:** Canvas 2D azimuth and elevation diagram with the filled horizon profile and Sun and Earth tracks across the window.
- **Deliverable:** ui/SkyPath.
- **Done when:** Earth's libration wobble is visible. Moves to a tab on phones.

### T4.6 — 2D companion

**Owner:** P4 · **Depends on:** T4.1 · Cut order: 6 · **Specs:** Part01; Part07

- **Do:** Moon-, Sun- and Earth-centric 2D views following the 3D selection, showing which parts of the Moon are lit, with a south polar inset and the smooth-sphere label.
- **Deliverable:** ui/Companion2D.
- **Done when:** The label says terrain shadows are not shown. The polar inset appears only near the south pole.

### T4.7 — Pin recolouring by Find sites outcome

**Owner:** P4 · **Depends on:** T4.3; T2.6 · Cut order: 9 · **Specs:** Part08; Part07

- **Do:** Recolour Moon-scale pins by Confirmed, Possible or Fail for the active profile and window, using ring style and text as well as colour.
- **Deliverable:** Update to gl/scenes/moon.ts.
- **Done when:** Outcome is readable without colour.

### T4.8 — Phone layout and performance pass

**Owner:** P4 · **Depends on:** T4.2; T4.3; T3.2 · Core · **Specs:** Part01; Part07

- **Do:** Touch controls (one-finger orbit, pinch zoom), large scrub control, bottom sheet behaviour, pixel ratio cap, dynamic resolution, battery and heat checks.
- **Deliverable:** Layout and quality changes across gl/ and ui/.
- **Done when:** Tested on a real phone with the result recorded in the validation report.


## Phase 5 — Game and extras

Find sites, challenges, explainers, power panel, permalinks, offline, remaining data.

### T5.1 — Find sites, profiles and challenges UI

**Owner:** P2 · **Depends on:** T2.6; T3.7 · Cut order: 8 · **Specs:** Part08

- **Do:** UI for the mission profiles, the Find sites grouped list (Confirmed, Possible, Fail), preset challenges with the star outcomes, and the Planner and Game switch.
- **Deliverable:** ui/FindSites, ui/Challenges.
- **Done when:** Presets are labelled example. Scoring uses the cautious end only.

### T5.2 — Explainer text

**Owner:** P1 · **Depends on:** T2.4 · Core · **Specs:** Part07

- **Do:** Write the six explainers (low polar Sun, libration, horizon profile, clear marginal blocked, line of sight is not a link, why small shifts matter). Maximum about 60 words each, plain sentence first, filled with the current state where useful. P4 reviews them for plain language.
- **Deliverable:** web/src/content/explainers.ts.
- **Done when:** Each explainer is accurate, reviewed by P4, and avoids the forbidden wording.

### T5.3 — Learn drawer and help chips

**Owner:** P1 · **Depends on:** T5.2; T3.1 · Core · **Specs:** Part07

- **Do:** A small question-mark chip beside each explained item opening the explainer, plus a Learn drawer listing all six.
- **Deliverable:** ui/Learn.
- **Done when:** Works on phone and desktop. Does not block the scrubber.

### T5.4 — Power panel UI

**Owner:** P3 · **Depends on:** T2.7; T3.1 · Cut order: 3 · **Specs:** Part10

- **Do:** Optional panel in Planner mode, off by default, with the permanent banner and ignored-effects list. Orientation presets, efficiency and area inputs, the cautious and optimistic energy range, and the battery line (collapsed).
- **Deliverable:** ui/PowerPanel.
- **Done when:** The banner is always visible. Power never appears in the compare chips or in game scoring.

### T5.5 — Apollo mode and quick-jumps

**Owner:** P2 · **Depends on:** T5.7; T3.9 · Cut order: 2 · **Specs:** Part05

- **Do:** Quick-jump to each Apollo landing date and to other mission dates once verified.
- **Deliverable:** ui/QuickJumps.
- **Done when:** Dates are checked against mission records before shipping.

### T5.6 — Permalinks and service worker

**Owner:** P2 · **Depends on:** T3.7 · Cut order: 4 · **Specs:** Part09; CONTRACTS section 9

- **Do:** Encode scenarios in the URL. Add a minimal service worker with versioned cache names caching the app shell, needed ephemeris years and horizon files.
- **Deliverable:** core/permalink.ts and public/sw.js.
- **Done when:** A deployed build loads offline for the demo scenarios. Tested in a private window. A new deploy never serves stale data.

### T5.7 — Remaining ephemeris years

**Owner:** P3 · **Depends on:** T1.3 · Cut order: 2 · **Specs:** Part05; Part04

- **Do:** Generate the Apollo-era years first (1969-1972), then 1973-2023 and 2035 to the end of kernel coverage. Decide storage: commit what fits, or host the rest elsewhere. Recompute the hosting size.
- **Deliverable:** Remaining data/ephemeris files and a storage note in data/README.md.
- **Done when:** Any year requested by the app loads or shows a clear out-of-range message.

### T5.8 — Lander-class horizons and IM-1

**Owner:** P3 · **Depends on:** T1.6; T1.8 · Cut order: 1 · **Specs:** Part03

- **Do:** Generate horizon files for all three lander classes. Investigate the 75 degree south 30 m DEM for IM-1 and record whether it is suitable and its size.
- **Deliverable:** More data/horizon files and a short note.
- **Done when:** IM-1 stays geometric unless a validated terrain result exists.

### T5.9 — Custom terrain end-to-end test

**Owner:** P3 · **Depends on:** T1.7; T3.9 · Cut order: 7 · **Specs:** Part03; Part05

- **Do:** Test the full custom-coordinate path including cold start, timeout, and the geometric fallback label. Add a prewarm script.
- **Deliverable:** pipeline/tools/prewarm and a test log.
- **Done when:** With the backend stopped the app shows a geometric result labelled as such.

### T5.10 — Lunar feature labels and Moon Kit textures

**Owner:** P4 · **Depends on:** T4.3 · Optional · **Specs:** Part01; Part02; Data_Source

- **Do:** Downscale NASA CGI Moon Kit colour and elevation textures for offline WebGL2 Moon-scale rendering (resolving the T4.3 texture source open item) and convert a curated subset of USGS / IAU lunar feature names to lightweight GeoJSON for crater and region labels, kept strictly separate from spacecraft landing-site records.
- **Deliverable:** Offline Moon textures in web/public/ and feature GeoJSON in web/src/data/, integrated into gl/scenes/moon.ts.
- **Done when:** Textures load offline within the bundle budget with NASA SVS credit noted, and feature labels render without overlapping or being confused with landing sites.

### T5.11 — Non-polar terrain horizons with SLDEM2015

**Owner:** P4 · **Depends on:** T1.5; T5.5 · Cut order: 2 · **Specs:** Part03; CONTRACTS section 4; Data_Source

- **Do:** Download or extract SLDEM2015 (60°S–60°N, ~60 m/pixel) patches for non-polar sites (Apollo 11, 15, 17 and Chang'e-4) and run them through pipeline/horizon/horizon.py so non-polar sites are not limited to geometric horizons.
- **Deliverable:** Non-polar horizon files in data/horizon/ and a short validation note.
- **Done when:** Horizon files pass CONTRACTS section 4 checks and carry their 60 m SLDEM2015 tier and source label.
- **Status note:** Deferred, not part of this release. Taken over by P3 from P4 on 2026-11-15 and set to Blocked after investigation (`docs/progress/T5.11.md`). Two blockers: (1) there is no 60 m tier, and `web/src/data/science.ts` maps every terrain resolution above 20 m to `terrain_80m`, so 60 m horizons would carry the wrong badge, method text and margin; doing it honestly needs a `terrain_60m` contract change (CONTRACTS sections 1, 3 and 6, plus a starting margin; reusing the 80 m value of 0.5° would be the cautious choice) and edits in about 8 P2/P4 files. (2) The SLDEM2015 512 ppd tiles at `imbrium.mit.edu` are raw 1.4 GB files and the four sites need 7 of them (9.9 GB) at a measured 0.18 MB/s; fetching only the needed patches by byte ranges (about 450 MB) would take about 5–15 minutes. The PDS label gives heights in km relative to the 1737.4 km sphere. The non-polar sites stay `geometric`, clearly labelled.


### T5.12 — Site-view lander, paths, mission card and drag momentum

**Owner:** P4 · **Depends on:** T4.2 · Optional · **Specs:** Part01; Part07; gl/CLAUDE.md

- **Do:** In the first-person site sky view, draw an illustrative generic lander with two solar wings (about 30 shapes, no external assets, labelled illustrative and tagged assumption); add Sun path, Earth path and All paths toggles that draw each body's track over one full cycle as an exactly closed loop (Sun about 29.5 d, Earth about 27.2 d; the small leftover drift is spread along the path, exact at the current time and at most 0.07° off elsewhere); add a Mission window card that shows only the scenario window and the computed Sun, Earth and both-visible intervals; add a short momentum glide to all drags (Moon view, site view, floating panels). Scrub bars stay direct because they set an exact time.
- **Deliverable:** `gl/shaders/site.frag.ts` lander, `gl/inertia.ts`, `ui/SiteView/skyTrack.ts`, `ui/SiteView/missionProgress.ts` with tests, and the toggles and card in `ui/SiteView/SiteView.tsx`.
- **Done when:** The lander, path toggles and card work in the site view at a geometric and a terrain-aware site; drags coast to a stop and respect reduced motion; no descent or surface-operation phases or durations appear that no source supports; typecheck, tests and build pass.
- **Status note:** Requested by the project owner and built outside the original plan (PR 53). Adds two internal shader uniforms, `uLanderOn` and `uObsHeightM`; the team lead must confirm these are not a contract change. No power output is modelled and there is no Moon path (the viewer stands on the Moon). Not yet tested on a real phone (T6.3).

## Phase 6 — Validation and freeze

Validation report, usability test, phone test, deployment, recorded fallback, freeze.

### T6.1 — Validation report

**Owner:** P1 · **Depends on:** T1.9; T2.4 · Core · **Specs:** Part04; Part06; Part11

- **Do:** Write docs/VALIDATION.md: the Horizons table, an 18.6-year hourly comparison with PGDA product 69, margin tuning with the reasoning, interpolation error, sensitivity to the 150 km range, and DEM-edge effects.
- **Deliverable:** docs/VALIDATION.md and the scripts.
- **Done when:** Differences are reported and explained, not tuned away. Final margin values are recorded in core/config.ts and in the report.

### T6.2 — Usability test

**Owner:** P1 · **Depends on:** T3.7; T3.5 · Core · **Specs:** Part11

- **Do:** Ask one person outside the team to complete the journey unaided (pick a site, read the result, compare, say what changed) in about ten minutes without explaining any term. Record what blocked them.
- **Deliverable:** docs/usability_notes.md.
- **Done when:** Blocking issues are fixed or listed. Nothing is explained beforehand.

### T6.3 — Real-phone test

**Owner:** P4 · **Depends on:** T4.8 · Core · **Specs:** Part01; Part09

- **Do:** Test the deployed build on at least one real phone: frame rate, heat after five minutes, touch controls, bottom sheet, fallback when WebGL2 features are missing.
- **Deliverable:** A short result note in docs/VALIDATION.md.
- **Done when:** Result recorded with device model and browser.

### T6.4 — Frontend deploy and tag

**Owner:** P2 · **Depends on:** T3.7 · Core · **Specs:** Part09; Part11

- **Do:** Deploy through the GitHub integration. Check in a private window. Tag v1.0-hackathon on the last good commit. Keep the previous good tag.
- **Deliverable:** Public URL and tag.
- **Done when:** Public URL opens without login. A previous tag exists to roll back to.

### T6.5 — Backend verification

**Owner:** P3 · **Depends on:** T1.7; T5.9 · Cut order: 7 · **Specs:** Part04

- **Do:** Verify the deployed backend, document cold start time, and schedule a prewarm before the demo.
- **Deliverable:** Short note in backend/README.md.
- **Done when:** Cold start time recorded. Fallback tested.

### T6.6 — Record the fallback demo

**Owner:** P4 · **Depends on:** T6.4 · Core · **Specs:** Part01; Part11

- **Do:** Record the full pitch path on the deployed build so it can play over the live numbers if the venue GPU or network fails.
- **Deliverable:** A video file stored outside git and linked in docs/README.md.
- **Done when:** The recording shows real data and the tier labels.

### T6.7 — Feature freeze

**Owner:** P1 · **Depends on:** T6.1; T6.2 · Core · **Specs:** Part11

- **Do:** Call the freeze together. After it, only confirmed important bug fixes are merged.
- **Deliverable:** A freeze note in the team chat.
- **Done when:** No untested merges after the freeze.


## Phase 7 — Submission

Summary, citations, AI disclosure, demo artefact, submission and rehearsal.

### T7.1 — Summary and project details

**Owner:** P1 · **Depends on:** T6.1 · Core · **Specs:** Part11

- **Do:** Write the 50-200 word summary and the project details (what it does, how it works, benefits, tools). State what is implemented versus planned.
- **Deliverable:** docs/submission_text.md.
- **Done when:** Word count is within range. Every claim is matched to a task that is Done.

### T7.2 — Citations and AI disclosure

**Owner:** P1 · **Depends on:** T6.1 · Core · **Specs:** Part11; PHASES commit protocol

- **Do:** List the NASA data actually used with product names and URLs. Compile the AI/SI disclosure from commit trailers and each person's tool use. Do not include generated NASA logos.
- **Deliverable:** docs/citations.md and docs/ai_disclosure.md.
- **Done when:** Horizons is cited as a validation use. Shader code from Claude and Gemini is listed.

### T7.3 — Public demo artefact

**Owner:** P4 · **Depends on:** T6.6 · Core · **Specs:** Part11

- **Do:** Make either a deck of at most seven slides (title counts) or a video of at most 30 seconds (English subtitles if needed) at a public link with no login. Do not include names, voices or likenesses of minors.
- **Deliverable:** One public link.
- **Done when:** The link opens in a private window without signing in.

### T7.4 — Submit with proof

**Owner:** P1 · **Depends on:** T7.1; T7.2; T7.3; T6.4 · Core · **Specs:** Part11

- **Do:** Submit on the official portal several hours before the deadline. P2 checks every link in a private window. Capture proof of submission.
- **Deliverable:** Proof saved outside git.
- **Done when:** All links open without login.

### T7.5 — Pitch rehearsal

**Owner:** P4 · **Depends on:** T6.4 · Core · **Specs:** Part11

- **Do:** Run the five-minute pitch end to end with a timer at least twice. Everyone answers the rehearsal questions in Part 11.
- **Deliverable:** A final script and slide order.
- **Done when:** Runs inside five minutes. Each person can answer their questions.

## Open items and unverified facts

These are not decided or not confirmed. Resolve them in the task named, and write the result into the matching spec file.

| Item | Detail | Task |
|---|---|---|
| Event timetable and rules | Start of hacking and the submission deadline (2026-11-15 23:59) are confirmed by the team lead (T0.3, `README.md`). The pitch slot and the rule about building early are still `unverified`. | T0.3 |
| Chang'e-4 coordinates and date | **Sourced in T1.4** from LROC (45.457 S, 177.589 E, 3 January 2019). P1 still has to check them before `verified` becomes true. | T1.4 |
| Apollo landing dates | **Resolved in T5.5:** Apollo 11 (`1969-07-20`), Apollo 15 (`1971-07-30`), and Apollo 17 (`1972-12-11`) landing dates verified against NASA NSSDC (`apollo.html`, `apolloland.html`); quick-jumps start at 00:00 UTC in `web/src/ui/QuickJumps/QuickJumps.tsx`. | T5.5 |
| Blue Ghost touchdown point | Only the LROC target was found. T1.4 searched the LROC pages and found no touchdown coordinates, so the site stays a target. | T1.4 |
| Kernel coverage and de440s substitution | **Resolved in T1.1:** `de440s.bsp` covers 1849-12-25 to 2150-01-21 UTC for the Sun, Earth and Moon, enough for every planned year; see Part04 and `pipeline/reports/kernel_check.md`. | T1.1 |
| LT+S correction in a rotating frame | **Settled in T1.2:** spkezr straight into MOON_ME with LT+S matches Horizons to 0.000021 degrees; see pipeline/reports/first_result.md. CONTRACTS section 2 has been updated with this result. | T1.2 |
| Horizons query syntax for a lunar site | **Confirmed in T1.2** (coord@301, GEODETIC, SITE_COORD east lon, lat, alt km, QUANTITIES 4,13,20). | T1.2 |
| DEM height reference | **Supported in T1.5**: PGDA products 69 and 95, the Barker et al. 2021 paper and the files' own CRS all give a 1737.4 km sphere; the product 78 and 90 pages do not say it in words. See Part03. CONTRACTS section 1 still carries the old unverified note (owner to update). | T1.5 |
| Moon texture source | **Resolved in T4.1 and T5.10:** NASA CGI Moon Kit (SVS 4720) colour and elevation maps downscaled into 4k offline textures (`tools/build_textures.py`, credits in `web/public/textures/CREDITS.md`); IAU/USGS Gazetteer crater/region labels in `web/src/data/lunarFeatures.json`, separated from landing sites. | T4.3; T5.10 |
| Moon Trek tile or download service | Page content could not be retrieved. | T4.3 |
| 75 degree south 30 m DEM for IM-1 | **Investigated in T5.8:** `LDEM_75S_30MPP_ADJ.TIF` is 2,802,850,273 bytes. Read remotely, it is the same product family as the 20 m file, agrees to 0.10 m at IM-1, covers IM-1's full 150 km horizon (720/720 rays against 367 on the 20 m DEM), and matches the 20 m horizon to at most 0.157° on shared rays (`pipeline/reports/im1_dem75_check.md`). Suitable in principle; IM-1 stays `geometric` because the contract has no 30 m tier and no independent validation exists. Small and large 20 m horizons are generated (12 files). | T5.8 |
| Lander class values | **Resolved in T1.8:** `data/lander_classes.json` defines `small` (1.5 m, 1.0 m²), `medium` (2.0 m, 2.0 m²), and `large` (5.0 m, 6.0 m²), all explicitly marked `"example": true` (`source: null`) and synced with `web/src/core/config.ts`. | T1.8 |
| Margin values | **Confirmed in T6.1 (`web/src/core/config.ts`, `docs/VALIDATION.md`):** `0.25°` (`terrain_20m`), `0.50°` (`terrain_80m`), and `0.05°` (`geometric`) retained as tuned assumptions backed by sub-cell sensitivity (`0.034°–0.749°`), 20 m vs 80 m diff (`0.133°` mean / `1.37°` max), and interpolation/Horizons bounds. | T6.1 |
| Time-control speed presets | A proposal, tune on screen. | T3.6 |
| Mission profile values | Arbitrary starting values, labelled example. | T2.6 |
| Colour-vision check of the data palette | Not yet tested. | T0.4 |
| Render and Vercel free-tier limits | RAM, disk, file count and size limits not verified. | T0.3 |
| iOS versions needed for WebGL2 | Not verified. | T6.3 |
| Phone tester | Assigned to P4 for now. Confirm. | T6.3 |
| Closeup detail option | Option A (stylised sphere) or B (south-pole hillshade). Deferred to the event. | T4.3 |
| Ephemeris storage beyond the priority years | Commit what fits, host the rest elsewhere. | T5.7 |
| Download timing | At home or at the start of the event. | T0.2 |

## Decisions already made (do not reopen without the team lead)

- Accent colour is the Praxis red `#C1121F`, with more visible whites (`Design_Language.md`).
- Renderer is raw WebGL2. No three.js. No chart library. No state library.
- SPICE is the computation source. Horizons is a validation source.
- Terrain horizon source is the 20 m LOLA DEM for curated sites and the 80 m DEM for custom points, with a geometric fallback.
- Visibility is three-state with ranges. Scoring uses the cautious end.
- Lander class is a scenario parameter, not a site filter. Sites are grouped by mission need dynamically, never by fixed category.
- Science needs (ice, shadowed regions) and landing-safety filtering are out of scope.
