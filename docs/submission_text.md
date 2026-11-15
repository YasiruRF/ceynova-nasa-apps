# CeyNova — Submission Summary & Project Details

## Project Summary (50–200 words)

**Word count:** 127 words (verified verbatim below).

CeyNova is an interactive lunar visibility planner built on NASA LOLA elevation models and NAIF SPICE ephemerides. By shifting landing site coordinates slightly or delaying launch by hours or months, solar elevation and Earth geometry at the lunar south pole change dramatically. CeyNova turns precomputed horizon profiles and 1800-second binary ephemeris tables into continuous timelines of **Sun above terrain horizon**, **line of sight to Earth**, and **Both Sun and Earth visible**. Users glide seamlessly from true-scale Sun-Earth-Moon space through an interactive 3D lunar globe down to a first-person south polar skyline, compare two sites or launch dates side by side with the Delay Explorer, test mission constraint profiles, and inspect conservative Clear, Marginal, and Blocked uncertainty bands backed by independent JPL Horizons and PGDA Product 69 validation.

---

## Project Details

### What It Does

CeyNova answers four core mission-planning and educational questions for lunar surface operations without hiding assumptions behind opaque dashboards:

1. **Multi-scale 3D spatial context (`MOON_ME`):** Arrives at true scale in the Sun-Earth-Moon system, orbits a 4k NASA CGI Moon Kit lunar globe with clickable curated landing sites and non-overlapping IAU/USGS cartographic labels, and descends onto the lunar surface to show the live first-person azimuth-elevation skyline against actual terrain ridges.
2. **Site and epoch timing (`1969–1972`, `2019`, `2024–2040`):** Displays synchronized timelines, altitude-margin clearance curves, continuous rise/set interval statistics, a polar sky-path diagram showing Earth's ~18.6-year libration wobble, and quick-jumps to Apollo and modern robotic dates.
3. **Comparison and sensitivity exploration:** Pairs any two scenarios (different sites, coordinates, lander mast heights, or start dates) with delta chips and a live Delay Explorer strip to quantify how small coordinate shifts or schedule slips alter continuous windows.
4. **Honest fidelity and uncertainty:** Separates `Terrain-aware, 20 m DEM` south-polar sites from smooth-sphere `Geometric` sites, wraps every boundary crossing in explicit `Clear`, `Marginal`, and `Blocked` bands (`0.25°` for 20 m terrain, `0.05°` geometric), and runs offline via a versioned Service Worker plus optional FastAPI custom-coordinate ray marching.

### How It Works

- **Offline Astronomical Pipeline (`pipeline/`):** Queries NAIF SPICE (`de440s.bsp`, `moon_pa_de440_200625.bpc`, `moon_de440_250416.tf`, `naif0012.tls`, `pck00011.tpc`) in `MOON_ME` (`LT+S`) to emit compact `1800 s` float32 binary tables (~491 KB/year) interpolated in the browser via uniform Catmull-Rom cubics (max elevation error `2.57e-06°`). Terrain horizons ray-march LOLA `20 m` / `80 m` DEMs out to `150 km` using progressive overview bands with explicit spherical dip and `NaN`/edge invalidation (`valid` mask).
- **Client Compute & WebGL2 Engine (`web/`):** A dedicated Web Worker evaluates intervals in chunks against TypeScript geometry and observer contracts matching the Python reference pipeline (`<= 2.1e-05°` vs JPL Horizons). Pure CSS tokens (`#000000` canvas, `#f59e0b` Sun, `#38bdf8` Earth, `#c1121f` structural accent) and custom GLSL shaders drive desktop and responsive `< 640 px` bottom-sheet UIs, including the Game/Planner switch, Find Sites challenge scoring, Learn help chips, and illustrative Power estimation panel.
- **Validation Harness (`pipeline/validation/`):** Cross-checks predictions offline against JPL Horizons (`80` comparisons across `5` sites) and `149,040` hourly steps (`2024–2040`) against PGDA Product 69 `AVGVISIB` GeoTIFFs (`AVGVISIB_85S_060M_201608*.TIF`).

### Benefits

- Makes complex south-polar illumination and Earth-visibility geometry immediately legible to mission analysts, students, and educators on desktop or mobile browsers with zero login barrier.
- Replaces static average-percentage maps with time-ordered continuous outage lengths, schedule-shift sensitivity, and clear data-provenance badges.
- Surfaces what physical models omit (radio-link budgets, slope/regolith mechanics, thermal constraints, and DEM edge gaps) rather than presenting rough approximations as mission sign-off.

### Tools & Software Stack

- **Data & Pipeline:** Python 3, `spiceypy`, `numpy`, `rasterio`, `numba`, `fastapi`, `uvicorn`, `pytest`.
- **Frontend & 3D:** React 19, TypeScript 5, Vite 6, Vitest, Web Workers, raw WebGL2 / GLSL ES 3.0 shaders, Canvas 2D charts, Service Worker (`web/public/sw.js`).
- **Build & QA Tools:** `tools/update_task.py`, `tools/check_plan.py`, `tools/build_progress.py` (generating `dist/progress.html` and `web/public/progress.html`).

---

## Implemented vs Planned / Open Scope

Every capability claimed above maps directly to verified tasks in `docs/CeyNova_Tasks.xlsx`:

| Scope Area | Status in Repo (`docs/CeyNova_Tasks.xlsx`) | Notes & Evidence |
|---|---|---|
| Core Python SPICE pipeline, binary ephemerides (`1969–1972`, `2019`, `2024–2040`), `20 m` south-polar horizon profiles (`shackleton_rim`, `peak_near_shackleton`, `malapert_massif`, `im2_mons_mouton`), observer-height contract v2 | **Implemented** (`T1.1–T1.6`, `T1.9`, `T5.7` Done / In review) | Verified vs JPL Horizons (`<= 0.000021°`), interpolation check (`2.57e-06°`), and horizon plausibility reports. |
| Pure TypeScript geometry, interval extraction, metrics, Find Sites / Profiles / Challenges scoring, illustrative Power calculator, Permalinks, and Service Worker | **Implemented** (`T1.8`, `T2.1–T2.7`, `T5.6` Done / In review) | Covered by 462 passing Vitest unit tests (`46` test files, `2` intentionally skipped integration guards) and clean `tsc --noEmit && vite build`. |
| WebGL2 multi-scale Moon + Site Skyline scenes, IAU/USGS `lunarFeatures.json` globe labels, Sky Path plot, 2D Companion, Compare, Delay Explorer, Learn drawer, Power UI, Quick-Jumps | **Implemented** (`T3.0–T3.10`, `T4.1–T4.7`, `T5.1–T5.5`, `T5.10` Done / In review) | Responsive layout including `< 640 px` sheet (`T4.8` code implemented; awaiting physical device timing in `T6.3`). |
| Custom coordinate `/horizon` FastAPI endpoint, Docker config, and `prewarm.py` | **Implemented** (`T1.7`, `T5.9` In review) | `23` Python backend/prewarm unit tests passing; fallback to labelled `geometric` horizon when offline verified. |
| JPL Horizons + 149,040-hour PGDA Product 69 validation, submission text, citations, AI disclosure, 7-slide deck (`web/public/deck.html`), 5-min pitch script | **Implemented** (`T6.1`, `T7.1–T7.3`, `T7.5` In review) | Reported in `docs/VALIDATION.md`, `pipeline/validation/product69_table.md`, and `docs/`. |
| Lander `small`/`large` 20 m terrain files and the IM-1 75°S DEM check (`T5.8`) | **Implemented** (`T5.8` In review) | 12 horizon files (`small` 1.5 m, `medium` 2 m, `large` 5 m example heights × 4 south-pole sites) from the 20 m LOLA DEM. The 75°S 30 m DEM matches the 20 m DEM at IM-1 (horizon within 0.157°, `pipeline/reports/im1_dem75_check.md`), but `im1_odysseus` stays `geometric` (no 30 m tier). IM-1's real terrain horizon reaches about 11°, so its geometric result is optimistic. |
| Terrain across the Moon: `SLDEM2015` and LOLA 60°S 60 m horizons, 17 new candidate sites (`T5.11`) | **Implemented** (`T5.11` In review) | 27 sites, all terrain-aware: 10 at 20 m (4 original, 6 Artemis III candidate sites) and 17 at 60 m (Apollo 11, 15, 17, Chang'e-4, Blue Ghost 1, IM-1, Peak near Cabeus B and 10 NASA Constellation regions). Checks in `pipeline/reports/t511_terrain_check.md`; the 60 m margin is a starting guess. |
| Live host deploy verification, fallback screen video, external usability test, real-phone benchmark, freeze & portal proof | **Planned / Open** (`T6.2–T6.7`, `T7.4`) | Require external participants, physical phones, live Render/Vercel URLs, screen capture outside git, and final portal submission. |
