# pipeline/CLAUDE.md — SPICE ephemeris, horizon engine, validation

Read the root `CLAUDE.md` first. Governing documents: `docs/Part03_Fidelity_and_Horizon.md`, `docs/Part04_Pipeline.md`, `docs/Part05_Time_and_Coordinates.md`, `docs/CONTRACTS.md` sections 1 to 4, `docs/Prerequisites.md`, `docs/Mistakes.md`. Owner: P3.

## Rules

1. **SPICE is the computation source. Horizons is validation only.** Use `spiceypy` with the kernels in `data/kernels/`. Never call Horizons to produce shipped data.
2. **Frame:** `MOON_ME`, with the kernel set in `docs/Part04_Pipeline.md`. State frames explicitly in every function. Never combine vectors from different frames without converting.
3. **Follow the geometry in `CONTRACTS.md` section 1** (site frame, topocentric vectors, parallax, upper limb). Do not rederive it differently.
4. **Output formats are contracts:** the ephemeris binary (section 2), `sites.json` (section 3), the horizon JSON (section 4). Any change needs the owner's approval in a separate pull request.
5. **Horizon algorithm:** great-circle ray march with the exact spherical elevation formula, curvature included, rays that leave the DEM marked invalid (never filled with zero). Use the GeoTIFF's own CRS through `rasterio` and `pyproj`; never hand-code the projection except as a test.
6. **Reproducible:** every output is created by a script in `pipeline/`, with no manual editing. Every output file carries provenance (kernel names, DEM product and resolution, parameters, retrieval and generation time).
7. **Raw data is read-only.** Never modify or commit anything in `data/kernels/`, `data/dem/`, `data/validation/`.
8. **Tests (pytest):** every module has tests. CI has no kernels or DEMs, so any test that needs downloaded data must skip itself when the data is missing (`pytest.mark.skipif`), and the logic must also be covered by tests on small synthetic data. Add `pipeline/requirements.txt` so CI installs your dependencies. The horizon engine must pass the four tests in `CONTRACTS.md` section 4. The ephemeris generator must include a round-trip test and the interpolation-error check (below 0.01° or switch to a 600 s step).
9. **Validate, then trust.** Differences from Horizons are reported with numbers and explained, never tuned away. A difference above 0.05° (starting threshold) gets investigated.
10. **Be polite to public servers:** download each file once, use range requests, batch Horizons queries and cache the two validation timestamps per site.
11. **Unknowns stay unknown.** Items marked unverified in the docs (kernel coverage, `LT+S` in a rotating frame, Horizons syntax, DEM height reference) are tasks to settle with evidence; write the result into the matching spec file.
12. **Performance:** use numba for the ray march. Do not load a whole DEM into memory; read windows.

## Commands (confirm after T0.2)

Activate `.venv`, then `pytest pipeline`. Generators are run as modules, for example `python -m pipeline.ephemeris.generate --years 2024-2034`.
