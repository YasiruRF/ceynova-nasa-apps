# backend — horizon service

Implements **T1.7** (`docs/CONTRACTS.md` section 5) using FastAPI and the terrain horizon engine from `pipeline/horizon/` (T1.5).

Rules for this folder: `CLAUDE.md`. Environment variables: `docs/API_KEYS.md`.

## Endpoints

- `GET /health` -> `{"status": "ok", "dem": "<stem or null>"}` (cheap ping used for cold-start wakeups).
- `GET /horizon?lat=<deg>&lon=<deg east>&height_m=2&max_range_km=150&az_step_deg=0.5`:
  - Returns **horizon format 2** (`pipeline/horizon/profile.py`), including `ground_elevation_m`, `observer_height_m`, and `"resolution_m"`, cached in an LRU cache keyed on `(FORMAT_VERSION=2, DEM_PATH, round(lat, 4), round(lon, 4), height_m, max_range_km, az_step_deg)`.
  - `400 bad_parameters`: non-finite, missing, or out-of-range parameters, or `az_step_deg` not dividing 360.
  - `422 outside_dem`: latitude north of `-80.0` degrees or rays leaving the DEM before the first sample.
  - `503 busy`: `DEM_PATH` unset or unavailable on disk, or computation unavailable. The frontend falls back to a labelled geometric horizon whenever `/horizon` returns non-200 or times out.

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

## Container / Render deploy

Build from the repository root so `pipeline/horizon/` is packaged alongside `backend/`:

```bash
docker build -f backend/Dockerfile -t ceynova-backend .
docker run -p 8000:8000 -e ALLOWED_ORIGINS=https://your-app.vercel.app -e DEM_PATH=/data/LDEM_80S_80MPP_ADJ.TIF -v /path/to/dem:/data ceynova-backend
```

Environment variables (never committed): `ALLOWED_ORIGINS` (Vercel URL plus `http://localhost:5173`, no trailing slashes), `DEM_PATH`, `MAX_RANGE_KM` (default `150`), `CACHE_SIZE` (default `256`). Note: `pipeline/tools/prewarm.py` (T5.9) wakes the service and warms `/horizon` cache entries before demos. Render free-tier cold-start timing should be recorded here after remote deployment (T6.5).
