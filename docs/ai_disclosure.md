# AI / Synthetic Intelligence Disclosure (`T7.2`)

In accordance with NASA Space Apps Challenge disclosure requirements and repository commit-trailer auditing rules (`docs/PHASES.md`), this file documents all AI/SI tools used during CeyNova's development, where AI-assisted code lives, and how team verification gates tested every component.

---

## 1. Commit Trailer Summary (`git log --no-merges`)

Every commit contributing AI-assisted changes carries an explicit `AI-Assisted:` trailer (`claude`, `gemini`, `Gemini (Watson)`, or `codex`). Across the **`233` non-merge commits** prior to this submission-documentation commit:

| `AI-Assisted` Trailer | Commit Count | Primary Areas Contributed |
|---|---:|---|
| `claude` | `95` | Python SPICE & horizon pipeline (`pipeline/`), Horizon format v2, core TS geometry/metrics/scoring/power modules, React panels (`Learn`, `PowerPanel`, `SkyPath`, `FindSites`, `QuickJumps`, `Compare`, `ClearanceChart`), real-data store migration |
| `gemini` | `35` | WebGL2 render loop & context harness, post-processing chain, custom GLSL sphere & site-sky shaders (`web/src/gl/shaders/*`), `MoonView` & `SiteView` 3D scenes, design tokens (`tokens.css`), UI panels (`PanelManager`, `MethodPanel`), Service Worker (`sw.js`), FastAPI `/horizon` endpoint & `Dockerfile`, Product 69 validation, IAU/USGS feature GeoJSON & submission docs |
| `Gemini (Watson)` | `2` | Early floating `PanelManager` / responsive sheet layout (`T3.2`) and `T1.7` deferral log |
| `codex` | `14` | Observer-height v2 contract (`core/observer.ts`), interval gap extraction (`core/visibility.ts`), JPL Horizons production-height validation (`T1.9`) |
| Untyped / Human / Merge-prep (`none`) | `87` | Repository scaffolding, human review commits, tracker status updates, CSS/UI polish, merges (`T3.x`/`T4.x` refinements) |

*(Note: Commit `docs/ai_disclosure.md` and Steps 7–8 commits add `AI-Assisted: gemini` trailers as well.)*

---

## 2. WebGL2 Shader & AI-Authored Module Inventory

- **Custom GLSL ES 3.0 Shaders (written with Claude and Gemini assistance under `docs/CONTRACTS.md` §8 & `P4` review):**
  - `web/src/gl/shaders/chunks.ts` — Shared lighting, coordinate transforms, and analytical limb helpers.
  - `web/src/gl/shaders/moon.frag.ts` — Lunar south-polar & global surface shading with NASA CGI Moon Kit albedo and derived slope normal mapping (`lroc_color_poles_4k` / `moon_slope_4k`).
  - `web/src/gl/shaders/site.frag.ts` — First-person landing-site sky dome & terrain skyline horizon shader (`uHorizon` uniform, solar/Earth discs, azimuth/pole compass cues).
  - `web/src/gl/shaders/earth.frag.ts` — Day/night Earth terminator blending Blue Marble and Black Marble textures.
  - `web/src/gl/shaders/sun.frag.ts` & `web/src/gl/shaders/shaders.test.ts` — Solar disc shader and shader compile/contract test suite (`26` tests).
- **Interactive UI, Core Physics & Pipeline Tooling:**
  - Claude Code, Gemini (Antigravity / Watson), and OpenAI Codex were used interactively with team prompts to scaffold React/TypeScript modules, CSS layouts, Python ray-marching/ephemeris scripts, `FastAPI` endpoints, and documentation drafts.
  - Design decisions, dataset selection, uncertainty rules, visual art direction, and final pitch framing were directed by the CeyNova team (`P1–P4`).

---

## 3. Independent Verification & Human Oversight

AI output was **never treated as ground truth** and passed multiple automated and physical validation gates before shipping:

1. **JPL Horizons Gate (`T1.2`, `T1.9`):** `80` automated comparisons verified Python & TypeScript azimuth/elevation math against JPL Horizons to **`0.000021°`**, explicitly uncovering a `0.075°` light-time epoch frame trap prior to frontend wiring.
2. **17-Year PGDA Product 69 Gate (`T6.1`):** Automated validation compared CeyNova's `2024–2040` hourly runs (`149,040` samples) against NASA GSFC `AVGVISIB` 60 m rasters without hiding differences (`docs/VALIDATION.md`).
3. **Deterministic Unit & Build Gates:**
   - Python: `pytest` test suites covering `tools/`, `backend/`, `pipeline/tests/test_prewarm.py`, and `pipeline/tests/test_product69_compare.py`.
   - Frontend: `vitest` (`46` test files, `462` active tests covering geometry, visibility intervals, Catmull-Rom ephemeris, power, scoring, permalinks, and collision-free feature labels) plus strict `tsc --noEmit && vite build`.
4. **Scientific Integrity Rules (`docs/PHASES.md`, `tools/test_build_progress.py`):** Automated test checks enforce strict physics-only vocabulary (avoiding exaggerated energy, radio-link, safety, or ranking claims), explicit fidelity tier badges (`Terrain-aware, 20 m DEM` vs `Geometric`), and unverified data tags.
5. **Visual & Data Check:** NASA texture sources and IAU/USGS feature coordinates were cross-checked directly against NASA SVS, Visible Earth, PGDA, and `planetarynames.wr.usgs.gov`.
