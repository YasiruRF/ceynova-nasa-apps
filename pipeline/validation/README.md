# Horizons validation (T1.9)

This harness checks celestial geometry at five explicitly selected catalogue
locations. It uses the same T1.2 calculation for every site; Horizons is only the
reference used for comparison, never a source of shipped ephemerides.

Run from the repository root, using the environment with the existing
`pipeline/requirements.txt` installed and the six kernels from
`docs/Prerequisites.md` in `data/kernels/`:

```powershell
.\.venv\Scripts\python.exe -X utf8 -m pipeline.validation.horizons_compare
.\.venv\Scripts\python.exe -X utf8 -m pipeline.validation.horizons_compare --offline
```

The first command reuses saved responses and requests missing ones through
`pipeline/horizons.py`, batching both timestamps into one request per site/body.
The second command never makes network requests. Cached replies are small text
files in `pipeline/reports/horizons_raw/`; only an identical query digest is
reused. T1.2's rim replies use a different altitude and therefore do not match
the approved T1.9 default inputs.

Both commands write `pipeline/validation/horizons_table.md`. Exit codes:

- `0`: all 80 comparisons are present and no azimuth/elevation difference
  exceeds T1.2's 0.05 degree investigation threshold.
- `1`: comparisons are complete, but a difference needs investigation. The
  values are retained and an unresolved cause is labelled unresolved.
- `2`: incomplete or invalid inputs/results. Missing cases cannot pass.

## Scientific inputs

- Selected sites: `shackleton_rim`, `peak_near_shackleton`, `malapert_massif`,
  `im2_mons_mouton`, `apollo11`. Their coordinates, kinds, source citations and
  verification flags come from `data/sites.json`.
- Observer altitude is **0 m above the 1737.4 km lunar reference sphere at every
  site**, an assumption approved for T1.9. This is neither the measured ground
  elevation nor a mast height. Geometry agrees at a specified observer position;
  this does not establish the actual observer position on terrain.
- Defaults reuse `pipeline.first_result.UTC_TIMES`: 2026-11-14T12:00:00Z and
  2026-11-21T12:00:00Z. Override explicitly with `--times <ISO1> <ISO2>`, using
  distinct timezone-aware whole-second timestamps from 1962 onward, within
  kernel coverage. Offsets are normalized to UTC; Horizons' older UT1 output is
  intentionally unsupported here.
- SPICE uses `first_result.spice_sky`, hence the existing `MOON_ME` / `LT+S`
  calculation and parallax subtraction. No extra light-time rotation is applied.
- Sun/Earth azimuth, elevation, angular radius and range are compared. Horizons
  diameter in arcseconds is divided by 7200 to obtain angular radius in degrees.
  Differences are SPICE minus Horizons; azimuth wraps across north.
- Disk radii match T1.2's validation convention: Sun 695700 km and Earth
  equatorial 6378.137 km. The application's 6371 km Earth mean-radius assumption
  is unchanged. The G1 threshold governs azimuth/elevation only; other quantities
  retain their differences and units without invented pass thresholds.

The report includes query parameters, reply headers, catalogue/kernel/response
hashes, complete coverage counts and limitations. Fixed inputs and cached
responses generate identical Markdown; reply generation metadata remains in
the raw files. Catalogue `verified: false` labels remain visible. Celestial
geometry agreement does not validate terrain shadows, intervals, power or a
communications link.

## Tests and extension

```powershell
.\.venv\Scripts\python.exe -X utf8 -m pytest pipeline/tests/test_horizons_compare.py -q
.\.venv\Scripts\python.exe -X utf8 -m pytest pipeline -q
.\.venv\Scripts\python.exe -X utf8 tools/check_plan.py
```

Tests forbid live NASA requests. Synthetic fixtures check input validation,
observer/target metadata, timestamp joins, unit conversions, caching, incomplete
coverage and discrepancy reports. Real-kernel tests skip explicitly when their
local inputs are unavailable; a skip is not scientific validation.

The data flow is catalogue → explicit selection → UTC configuration → cached
Horizons rows and shared SPICE calculation → exact join → differences → report.
To add a supported fixed lunar site later, supply its complete catalogue record
and add its ID to an explicitly reviewed selection. The shared calculation does
not change. This task always requires the existing five sites by default.
