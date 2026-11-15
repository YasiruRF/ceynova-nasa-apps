# CeyNova — Five-Minute Pitch Script & Rehearsal Q&A (`T7.5`)

**Format:** 5-minute timed structure aligned with `docs/Part11_Delivery_Plan.md` and the 7-slide public deck (`web/public/deck.html`). All quantitative claims use **Sun above terrain horizon**, **line of sight to Earth**, and **Both Sun and Earth visible** framing with explicit fidelity tiers.

---

## 5-Minute Script Breakdown

### 1. The Problem (`0:00 – 0:40`, ~40s · Slide 1 · Speaker: P4)
"Near the lunar south pole, the Sun skims the horizon at shallow grazing angles — just one or two degrees up or down. Shift a rover or lander a few hundred meters, or slip a launch date by two weeks, and a ridge can hide the Sun or block direct line of sight to Earth for days. Existing planetary GIS tools can generate static percent-average maps, or raw ephemeris tables, but comparing **how long continuous windows stay open** across sites and dates — while keeping track of what the data actually guarantees — is still difficult for planners, students, and educators."

### 2. Multi-Scale Arrival (`0:40 – 1:15`, ~35s · Slide 2 · Speaker: P4)
"That's why we built **CeyNova**. We open at true scale in the Sun-Earth-Moon system, then glide to the Moon textured with NASA's CGI Moon Kit and IAU/USGS feature labels, kept strictly separate from landing sites. Notice every landing site pin uses both color and ring style — solid rings for **Terrain-aware, 20 m DEM**, dashed rings for smooth-sphere **Geometric** models — so uncertainty is visible before you click."

### 3. First-Person Evidence (`1:15 – 2:00`, ~45s · Slide 3 · Speaker: P4)
"Watch what happens when we descend to **Shackleton rim**. The first-person skyline renders the actual 20 m LOLA terrain horizon ray-marched out to 150 kilometers, while the bottom timeline tracks three simultaneous strips: **Sun above terrain horizon** in amber, **line of sight to Earth** in cyan, and **Both Sun and Earth visible** in crisp white hatches. The Clearance Chart right beside it shows our ±0.25° uncertainty band separating confident Clear periods from Marginal ridge grazes and Blocked shadows."

### 4. The Sensitivity & Delay Explorer (`2:00 – 2:45`, ~45s · Slide 4 · Speaker: P2/P4)
"Now let's compare **Shackleton rim** against **Peak near Shackleton** just tens of kilometers away — or hold the site fixed and drag the **Delay Explorer** across a full year. As you scrub the launch window forward or back, aligned difference chips quantify longest continuous outage, total visible hours, and simultaneous Sun-plus-Earth overlap immediately in a Web Worker."

### 5. Verdict Language & Mission Constraints (`2:45 – 3:30`, ~45s · Slide 5 · Speaker: P2)
"Because mission teams work from hard constraints, CeyNova switches between **Planner** mode — with an optional illustrative Solar input calculator and Learn explainers — and **Game / Find Sites** mode. Instead of declaring a single 'top-ranked spot', sites pass preset challenges cautiously as **Confirmed**, **Possible**, or **Fail** strictly after subtracting our margin, so thin grazes never masquerade as guaranteed windows."

### 6. Credibility & NASA Validation (`3:30 – 4:25`, ~55s · Slide 6 · Speaker: P1/P3)
"Every number traces back to real NASA datasets: runtime `MOON_ME` ephemerides from NAIF `de440s` SPICE kernels (`1969–1972`, `2019`, and `2024–2040` bundled offline with a versioned Service Worker) plus LRO LOLA 20 m terrain profiles (`docs/citations.md`). We validated every calculation independently: across 80 pairwise comparisons against **JPL Horizons**, azimuth and elevation agree within **`0.000021°`**; Catmull-Rom cubic interpolation stays within **`2.57e-06°`**; and across a 17-year **`149,040`-hour** run (`2024–2040`), our results align physically with **NASA PGDA Product 69** `AVGVISIB` maps — while transparently showing why sub-60 m ridge pixels around Shackleton and Peak near Shackleton swing sharply between adjacent cells."

### 7. Impact & Honest Limits (`4:25 – 5:00`, ~35s · Slide 7 · Speaker: P4)
"CeyNova also states what it does **not** claim: line of sight to Earth is pure geometry, not a radio-link budget; illustrative panel area guesses are tagged as examples; and IM-1 Odysseus stays honestly labelled Geometric due to `LDEM_80S` northern edge truncation. Ready offline, installable via Service Worker, and open to planners, classrooms, and space explorers everywhere — this is CeyNova."

---

## Rehearsal Q&A Preparation (`docs/Part11_Delivery_Plan.md`)

1. **Why these sites?**
   *Answer (P1/P3):* Our 10 curated sites span three purposeful groups: 4 Artemis/CLPS south-polar terrain sites (`shackleton_rim`, `peak_near_shackleton`, `malapert_massif`, `im2_mons_mouton`) with 20 m LOLA horizons; `im1_odysseus` near 80°S to demonstrate honest DEM-edge fallback (`Geometric`); plus Apollo 11, 15, 17, Chang'e-4, and Blue Ghost 1 so learners can explore historical & mid-latitude lighting across decades (`1969–1972`, `2019`, `2024–2040`). Representative rim/peak coordinates follow the deterministic PGDA Product 78 algorithm in `pipeline/site_pick.py` and are explicitly tagged `coord_kind: representative` (`unverified`).

2. **Which NASA datasets are used?**
   *Answer (P3):* **Runtime computation:** NAIF SPICE kernels (`de440s.bsp`, `moon_pa_de440_200625.bpc`, `moon_de440_250416.tf`, `naif0012.tls`, `pck00011.tpc`), LRO LOLA `LDEM_80S_20M` DEMs, and PGDA Product 78 (`Site04_final_adj_5mpp_surf.tif`). **Visual textures only:** NASA CGI Moon Kit (`SVS 4720`) and Earth Observatory Blue Marble (Dec 2004, Reto Stöckli) / Black Marble (2016, Joshua Stevens & Miguel Román). **Independent validation only:** JPL Horizons and PGDA Product 69 (`AVGVISIB_85S_060M_201608*.TIF`). Landing coordinates come from NSSDC/LRO Wagner et al. and LROC posts; lunar labels from IAU/USGS Planetary Nomenclature.

3. **Is terrain really included?**
   *Answer (P3):* Yes for our four south-polar sites (`shackleton_rim`, `peak_near_shackleton`, `malapert_massif`, `im2_mons_mouton`), where precomputed 720-azimuth (`0.5°` step) profiles in `data/horizon/*_medium.json` ray-march the 20 m LOLA south-polar DEM out to 150 km including planetary curvature dip (`-2.47°` at 150 km) and ground elevation + `2.0 m` mast height. Custom backend coordinates run the same engine (`GET /horizon`), falling back transparently to labelled `Geometric` mode when unreachable or outside `-80°` coverage.

4. **What is the uncertainty margin?**
   *Answer (P1):* `MARGIN_DEG` adds a conservative buffer around the horizon elevation (`±0.25°` for `terrain_20m`, `±0.50°` for `terrain_80m`, `±0.05°` for `geometric`). Readings inside `[h - margin, h + margin]` are classified `Marginal` instead of `Clear` or `Blocked`, and `Find Sites` `Confirmed` passes only use the cautious `h + margin` curve. The `0.25°` 20 m value is a tuned assumption backed by nearest-cell vs bilinear sub-pixel sensitivity (`0.034°–0.749°` in `pipeline/reports/horizon_files.md`).

5. **Is line of sight a radio / telemetry link?**
   *Answer (P1):* No — CeyNova explicitly reminds users in the UI and Learn explainers that **line of sight to Earth** only tests geometric elevation above the terrain horizon (and Earth-disc centre vs limb). Real telecom links require antenna pointing, station schedules, slant range, terrain multipath, and RF link-margin budgets that CeyNova intentionally omits.

6. **How was it validated?**
   *Answer (P1):* Three independent numerical layers (`docs/VALIDATION.md`): (a) **80 checks vs JPL Horizons** matching azimuth to `0.000000793°` and elevation to `0.000021°`; (b) **270,050 checks on Catmull-Rom ephemeris interpolation** confirming `2.57e-06°` worst error (`1800 s` step); and (c) **149,040 hourly evaluations (`2024–2040`) vs PGDA Product 69 `AVGVISIB` GeoTIFFs**, explaining physical 20 m vs 60 m ridge sensitivity (`peak_near_shackleton` 3×3 neighbor range `54.24%–85.96%`, `im2_mons_mouton` Sun agreement `-0.06 pp`).

7. **What did AI write and how was it checked?**
   *Answer (P2/P4):* Every AI-assisted commit carries an `AI-Assisted:` git trailer (`claude`, `gemini`, `Gemini (Watson)`, or `codex`, inventoried in `docs/ai_disclosure.md`). AI tools assisted with GLSL shaders (`web/src/gl/shaders/*`), React/TypeScript views, FastAPI endpoints, validation harnesses, and docs under strict team contracts (`docs/CONTRACTS.md`). Every module is verified by automated tests (`462` Vitest tests, `tsc --noEmit && vite build`, `pytest` pipelines/backend/tools) plus the JPL Horizons and Product 69 cross-checks above.
