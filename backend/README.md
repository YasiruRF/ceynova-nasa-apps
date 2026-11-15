# backend — horizon service

Implements **T1.7** (`docs/CONTRACTS.md` section 5) using FastAPI and the terrain horizon engine from `pipeline/horizon/` (T1.5).

Rules for this folder: `CLAUDE.md`. Environment variables: `docs/API_KEYS.md`.

## Endpoints

- `GET /health` -> `{"status": "ok", "dem": "<stem or null>"}` (cheap ping used for cold-start wakeups).
- `GET /horizon?lat=<deg>&lon=<deg east>&height_m=2&max_range_km=150&az_step_deg=0.5`:
  - `lander_class` is the class from `data/lander_classes.json` whose height equals `height_m` (1.5 small, 2 medium, 5 large; example values). Format 2 has no custom class, so any other height is labelled `medium`; `observer_height_m` is always the requested height.
  - Returns **horizon format 2** (`pipeline/horizon/profile.py`), including `ground_elevation_m`, `observer_height_m`, and `"resolution_m"`, cached in an LRU cache keyed on `(FORMAT_VERSION=2, DEM_PATH, round(lat, 4), round(lon, 4), height_m, max_range_km, az_step_deg)`.
  - `400 bad_parameters`: non-finite, missing, or out-of-range parameters, or `az_step_deg` not dividing 360.
  - `422 outside_dem`: latitude north of `-80.0` degrees or rays leaving the DEM before the first sample.
  - `503 busy`: no DEM on disk yet (`DEM_PATH` unset or missing, or still downloading from `DEM_URL`; the detail says which), or computation unavailable. The frontend falls back to a labelled geometric horizon whenever `/horizon` returns non-200 or times out.

## Run locally

```bash
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
# Also install numpy, rasterio, and numba (pipeline/requirements.txt) if running against a real DEM.
uvicorn main:app --reload --port 8000
curl http://localhost:8000/health        # {"status":"ok","dem":null}
pytest                                   # unit tests with stubbed engine
```

## DEM on the server (T6.5)

`backend/Dockerfile` downloads the 80 m DEM (`LDEM_80S_80MPP_ADJ.TIF`, 189,158,392 bytes) from PGDA **while the image is built** (`python -m backend.dem_fetch`) and sets `DEM_PATH=/app/dem/...`, so a cold start does not download it. The download is written to `.part`, checked against the server's Content-Length and `DEM_BYTES`, and only then renamed. If the file is missing at start and `DEM_URL` is set (for example a native Python deploy without the Dockerfile), the server downloads it in a background thread; meanwhile `/health` says `"dem": null` and `/horizon` answers `503 busy`, so the app shows its labelled geometric fallback. Measured from Colombo, PGDA sent about 0.23 MB/s (about 14 minutes for the file); the speed from Render's build servers is unverified.

Checked locally on 2026-11-15 with the DEM served from a local web server through `DEM_URL`: the file arrived at its full size, `/health` reported `LDEM_80S_80MPP_ADJ`, and `/horizon` gave 720/720 valid at 89.5°S, `partial` with 363/720 valid at 80.05°S, `outside_dem` at 75°S, and a cached repeat in 5 ms. Docker itself was not run (not installed on that machine).

## Container / Render deploy

Build from the repository root so `pipeline/horizon/` is packaged alongside `backend/`:

```bash
docker build -f backend/Dockerfile -t ceynova-backend .
docker run -p 8000:8000 -e ALLOWED_ORIGINS=https://ceynova-nasa-apps-web.vercel.app,http://localhost:5173 ceynova-backend
```

Environment variables (never committed): `ALLOWED_ORIGINS` (Vercel URL plus `http://localhost:5173`, no trailing slashes), `DEM_PATH`, `MAX_RANGE_KM` (default `150`), `CACHE_SIZE` (default `256`). Note: `pipeline/tools/prewarm.py` (T5.9) wakes the service and warms `/horizon` cache entries before demos. Render free-tier cold-start timing should be recorded here after remote deployment (T6.5).
