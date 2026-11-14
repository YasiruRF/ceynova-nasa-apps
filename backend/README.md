# backend — horizon service

**Status: stub.** Task T1.7, part 1 of 3. Only `GET /health` exists, so the Render deployment can be tested (cold-start time, free-tier limits). The real `GET /horizon` is specified in `docs/CONTRACTS.md` section 5 and arrives after the horizon engine (T1.5).

Rules for this folder: `CLAUDE.md`. Environment variables: `docs/API_KEYS.md`.

## Run locally

```bash
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
curl http://localhost:8000/health        # {"status":"ok","dem":null}
pytest                                   # 7 tests
```

## Render settings

| Field | Value |
|---|---|
| Root directory | `backend` |
| Runtime | Python 3 (pin 3.12, matching CI) |
| Build command | `pip install -r requirements.txt` |
| Start command | `uvicorn main:app --host 0.0.0.0 --port $PORT` |
| Health check path | `/health` |

Environment variables (Render dashboard, never committed): `ALLOWED_ORIGINS` (your Vercel URL plus `http://localhost:5173`, no trailing slashes), `MAX_RANGE_KM`, `CACHE_SIZE`, `DEM_PATH`. Do not set `PORT`; Render provides it. The stub reads only `ALLOWED_ORIGINS` and `DEM_PATH`.

## Remaining work for T1.7 (not done here)

- Observer-height integration: future `/horizon` replies must use `pipeline/horizon/profile.py`'s shared **format 2** serializer. It exports `ground_elevation_m` from the same engine result as the profile and preserves `observer_height_m` above ground; geometry uses their sum. Negative ground is valid; observer height is finite and nonnegative. No runtime horizon cache exists in this health-only stub. T1.7 must include schema version 2 in its cache namespace/key and discard legacy replies. Runtime API verification is pending T1.7; this correction does not add an endpoint or change `/health`.
- `GET /horizon` per `CONTRACTS.md` section 5, using the horizon engine from `pipeline/horizon/horizon.py` (T1.5). **Unverified:** whether Render makes `pipeline/` reachable from the `backend` root directory; if not, copy the module at build time and record how here.
- Error codes (`outside_dem`, `bad_parameters`, `busy`), LRU cache, request limits.
- DEM storage on Render (80 m file, 189,158,392 bytes). **Unverified:** free-tier RAM and disk limits.
- CORS for Vercel preview URLs: currently only the exact origins in `ALLOWED_ORIGINS` are allowed, so preview deployments will be blocked until this is decided.
- Record the measured cold-start time here.
