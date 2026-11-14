# Production-height integration: final checks

Reviewed 2026-11-14 on Windows, branch `task/T1.9-production-height-validation`.
Base: `de95ad739fc12d22e84086d45fa325cea87db73a`, fetched `origin/main` at review start.
This main already includes the observer-height integration (PR #39) and four-profile
migration (PR #40). No duplicate replay of the old three correction commits or
additional main merge was required. These changes are packaged separately for review.

## Scientific evidence

- Supplementary validator: `python -m pipeline.validation.production_height_compare`.
- Report: `production_height_table.md`, alongside this document; 80/80 quantities,
  four migrated medium observers and Apollo 11 at explicitly assumed total altitude 2 m.
- Ten requests (one per body/site, both timestamps batched), each cached separately
  as `t19_production_medium_*`. Offline replay completed with no new requests.
- SPICE uses the observer coordinates and altitude read back from the existing
  client's SITE_COORD serialization. Altitude rounding is at most 0.000469693 m
  in these inputs; maximum elevation effect is about 7.10e-11 degrees.
- Maximum absolute azimuth residual: 7.92796e-7 degrees; elevation: 2.09389e-5
  degrees. Neither exceeds the established 0.05-degree investigation threshold.
- Maximum range residual: 0.173087477102 km (Earth); Sun: 0.169797211885 km.
  These remain unexplained. Angular-radius residuals are also reported; neither
  quantity has an invented pass threshold. No model or radius was tuned.
- Validation uses the established equatorial Earth radius 6378.137 km, while
  browser/direct-SPICE tests use the app's declared mean radius 6371 km.
- Browser geometry at the full-precision migrated observer positions agrees with
  direct SPICE for Sun/Earth, five sites and both timestamps (20 sky cases).
- Existing T1.9 zero-altitude baseline: cached replay completed 80 comparisons,
  written separately to ignored `.venv/production-height/zero-altitude-replay.md`.
- SHA-256 comparison: all 22 protected tracked inputs unchanged, including the
  baseline validator/report, old raw replies, first-result report, golden fixture,
  catalogue, four migrated profiles and CONTRACTS. Initial/final manifests are
  local ignored evidence under `.venv/production-height/`.

## Checks actually executed

| Check | Result |
|---|---|
| `python -B -X utf8 -m pytest pipeline backend tools -q -r s -p no:cacheprovider --basetemp .venv/production-height/pytest-final` | 422 passed, 15 skipped; one existing Starlette/httpx deprecation warning |
| `node node_modules/vitest/vitest.mjs run` in web | 282 passed, 0 skipped |
| `node node_modules/typescript/bin/tsc --noEmit` in web | Passed |
| `node node_modules/vite/bin/vite.js build` in web | Passed; emitted all four format-2 terrain profiles |
| `python -B -X utf8 tools/check_plan.py` | Passed: 67 tasks, tracker and PHASES agree |
| Whitespace checks on source and documentation changes | Passed; raw NASA replies retain upstream trailing whitespace unchanged |
| Production-height online run and offline replay | Complete, 80 comparisons each |
| Original T1.9 cached replay | Complete, 80 comparisons |

The local Python executable is `.venv/Scripts/python.exe`; Node and all packages
were already installed. No dependencies or large terrain products were downloaded.

## Contract and main-integration review

- CONTRACTS sections 1/4: full reference-sphere altitude and required finite
  ground/mast metadata remain consistent with all four format-2 files.
- Sections 5/6: the parser requires matching site/class/coordinates/height, and
  preserves ground precision. API format/cache requirements are documented; the
  `/horizon` implementation remains deferred to T1.7.
- Section 8: found and fixed one remaining renderer integration defect. SiteView
  passed total altitude, then SiteScene.setHorizon reset camera altitude to the
  2 m mast height. The skyline setter now preserves the resolved total altitude.
  A regression exercises the real setters, positive/negative ground and geometric
  fallback. No shader, uniform or visibility rule changed.
- The main build exposed Windows module-resolution collisions between the
  TimeControls/Timeline components and similarly named utility modules. Two App
  imports now explicitly select `.tsx` components (already permitted by tsconfig).
  UI behaviour and utility names are unchanged; type check and build then passed.
- No new contract, ownership, threshold, golden input, ephemeris binary or profile
  schema change was needed. No task spreadsheet or task status was changed.

## Skipped and unavailable checks

All 15 Python skips require terrain files absent on this machine:

| Tests | Count | Missing input |
|---|---|---|
| First-result rerun | 1 | Site04 5 m tile (kernels and old replies are present) |
| Real horizon engine runs | 2 | 20 m / 80 m DEMs |
| Real horizon-check suite | 7 | 20 m and 80 m DEMs |
| Horizon-file generation and independent reread | 3 | 20 m DEM, or both DEMs |
| Site-tile reproducibility/projection | 2 | Site04, Site07 and Site23 5 m tiles |

Expected filenames: `LDEM_80S_20MPP_ADJ.TIF`, `LDEM_80S_80MPP_ADJ.TIF`,
`Site04_final_adj_5mpp_surf.tif`, `Site07_final_adj_5mpp_surf.tif`, and
`Site23_final_adj_5mpp_surf.tif`, under `data/dem/`.

The committed migration-vs-git-history test passed locally. P3's fresh DEM-sample
evidence is preserved in `pipeline/reports/horizon_format2_migration.md`; it was
not rerun or overwritten without the DEM. This run verifies geometry using those
profile heights, not independent ground truth or the skyline's physical accuracy.
No live backend `/horizon`, real-browser/phone rendering smoke test, or complete
T2.3 visibility/interval implementation was performed. Unknown-period return design
(separate gaps) and the site/sampler interface still need final coordination for T2.3.
