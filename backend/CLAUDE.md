# backend/CLAUDE.md — horizon API service (FastAPI)

Read the root `CLAUDE.md` first. Governing documents: `docs/CONTRACTS.md` section 5 (the API; follow exactly), `docs/Part03_Fidelity_and_Horizon.md`, `docs/Part04_Pipeline.md`, `docs/API_KEYS.md`. Owner: P3.

## Rules

1. **One job:** return a horizon profile for a point. No other endpoints beyond `GET /horizon` and `GET /health`.
2. **Same code as the pipeline:** import the horizon engine from `pipeline/horizon/horizon.py`; do not write a second implementation. Record how it is shared (package or copy at build time) in `backend/README.md`.
3. **DEM:** the 80 m product by default, from `DEM_PATH`. Read in windows; never load the whole file; use the overviews for distant rays. Never expose the DEM file itself.
4. **Errors are JSON** with the codes in `CONTRACTS.md` section 5 (`outside_dem`, `bad_parameters`, `busy`). The frontend treats any failure as "terrain data unavailable" and falls back to a labelled geometric result; make sure the failure modes are fast and clean.
5. **CORS:** allow only the origins in `ALLOWED_ORIGINS`.
6. **Secrets:** none are needed. Configuration comes from environment variables listed in `docs/API_KEYS.md`. Never commit `.env`; never log the environment.
7. **Cache** identical requests (LRU keyed on rounded latitude and longitude, height and range).
8. **Limits:** cap `max_range_km` at the `MAX_RANGE_KM` setting, bound the request rate, and return `busy` rather than queueing without limit.
9. **Free hosting sleeps.** Document the measured cold-start time in `backend/README.md` and keep `/health` cheap so a pre-demo ping is quick.
10. **Tests (pytest):** valid point, point north of −80°, bad parameters, cache hit, partial horizon near the DEM edge. Free-tier RAM and disk limits are unverified: check them before choosing how the DEM is stored.

## Commands (confirm after T1.7)

Run locally with `uvicorn`, test with `pytest backend`. Deployment is through Render's GitHub integration.
