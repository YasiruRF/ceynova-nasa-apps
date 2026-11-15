"""CeyNova horizon service (T1.7, docs/CONTRACTS.md section 5).

Provides GET /health (cheap wake probe) and GET /horizon (DEM-window terrain horizon
in format 2 with an LRU cache keyed on schema version 2, rounded coordinates, height,
range, and azimuth step). If the DEM is not on disk (DEM_PATH unset or missing, or still downloading from
DEM_URL, see dem_fetch.py), /horizon returns HTTP 503 ("busy") and the frontend falls back to a labelled
geometric horizon.
"""
from __future__ import annotations

import contextlib
import functools
import json
import math
import os
import re
import sys
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from backend import dem_fetch  # noqa: E402
from pipeline.horizon import patches  # noqa: E402
from pipeline.horizon.profile import FORMAT_VERSION, LANDER_CLASSES, build_profile  # noqa: E402

BACKEND_MAX_LAT_DEG = -80.0
PATCH_CACHE_DIR = dem_fetch.DEFAULT_DIR / "patches"
DEFAULT_HEIGHT_M = 2.0
DEFAULT_MAX_RANGE_KM = 150.0
DEFAULT_AZ_STEP_DEG = 0.5
MAX_CACHE_ENTRIES = int(os.environ.get("CACHE_SIZE", "256"))
LANDER_CLASSES_PATH = ROOT / "data" / "lander_classes.json"
FALLBACK_LANDER_CLASS = "medium"


def allowed_origins() -> list[str]:
    """Comma-separated ALLOWED_ORIGINS (docs/API_KEYS.md). Defaults to local development only."""
    raw = os.environ.get("ALLOWED_ORIGINS", "http://localhost:5173")
    return [o.strip().rstrip("/") for o in raw.split(",") if o.strip()]


def dem_path() -> Path | None:
    """Path to the DEM if it is on disk, else None: DEM_PATH, or the file DEM_URL downloads to (backend/dem_fetch.py)."""
    p = dem_fetch.target_path()
    return p if p is not None and p.is_file() else None


@functools.lru_cache(maxsize=1)
def class_heights() -> dict[str, float]:
    """Observer height (m) per lander class from data/lander_classes.json (T1.8, example values). Empty if unreadable."""
    try:
        doc = json.loads(LANDER_CLASSES_PATH.read_text(encoding="utf-8"))
        return {cid: float(c["height_m"]) for cid, c in doc["classes"].items() if cid in LANDER_CLASSES}
    except (OSError, ValueError, KeyError, TypeError):
        return {}


def lander_class_for_height(height_m: float) -> str:
    """The class whose observer height equals height_m, so the profile's lander_class matches the height it was computed for.

    The app asks with a class height (OBSERVER_HEIGHT_M) and discards a reply whose class differs from the one it wanted.
    Format 2 has no "custom" class, so any other height keeps the fallback label; observer_height_m is always the real height.
    """
    for cid, h in class_heights().items():
        if abs(h - height_m) < 1e-9:
            return cid
    return FALLBACK_LANDER_CLASS


def dem_name() -> str | None:
    """Product name of the DEM if DEM_PATH points at a file, else None."""
    p = dem_path()
    return p.stem if p else None


def _dem_retrieved_date() -> str:
    readme = ROOT / "data" / "README.md"
    if readme.is_file():
        m = re.search(r"Retrieved:\s*(\d{4}-\d{2}-\d{2})", readme.read_text(encoding="utf-8"))
        if m:
            return m.group(1)
    return "2026-11-14"


def _error(status_code: int, code: str, detail: str) -> JSONResponse:
    return JSONResponse(status_code=status_code, content={"error": code, "detail": detail})


def _parse_finite(raw: str | None, name: str) -> float:
    if raw is None or raw == "":
        raise ValueError(f"missing required parameter: {name}")
    try:
        val = float(raw)
    except ValueError as exc:
        raise ValueError(f"{name} must be a number") from exc
    if not math.isfinite(val):
        raise ValueError(f"{name} must be a finite number")
    return val


def _round_coord(deg: float) -> float:
    r = round(deg, 4)
    return 0.0 if r == 0.0 else r


def _run_engine(
    dem_file: str,
    lat_r: float,
    lon_r: float,
    height_m: float,
    max_range_km: float,
    az_step_deg: float,
    dem_product_override: str | None = None,
) -> dict:
    """Compute a format-2 profile dict from the configured DEM. Isolated for testability."""
    from pipeline.horizon.dem import RasterioDem
    from pipeline.horizon.horizon import compute_horizon

    dem_p = Path(dem_file)
    with RasterioDem(dem_p) as dem:
        res = compute_horizon(
            dem,
            lat_r,
            lon_r,
            height_m=height_m,
            az_step_deg=az_step_deg,
            max_range_km=max_range_km,
        )
    site_id = f"custom_{lat_r:+.4f}_{lon_r:+.4f}"
    doc = build_profile(
        res,
        site_id=site_id,
        lander_class=lander_class_for_height(height_m),
        dem_product=dem_product_override or dem_p.stem,
        dem_retrieved=_dem_retrieved_date(),
    )
    doc["resolution_m"] = doc["dem"]["resolution_m"]
    return doc


def _ensure_patch(lat_r: float, lon_r: float) -> tuple[Path, str]:
    """Build (or reuse from disk cache) a 60 m terrain patch for coordinates north of -80 deg."""
    src = patches.source_for(lat_r)
    site_id = f"patch_{lat_r:+.4f}_{lon_r:+.4f}"
    out = PATCH_CACHE_DIR / f"{site_id}.tif"
    if not out.is_file():
        if src == "SLDEM2015":
            patches.build_sldem_patch(site_id, lat_r, lon_r, out)
        else:
            patches.build_ldem60_patch(site_id, lat_r, lon_r, out)
    return out, src


@functools.lru_cache(maxsize=max(1, MAX_CACHE_ENTRIES))
def _cached_horizon(
    format_version: int,
    dem_file: str,
    lat_r: float,
    lon_r: float,
    height_m: float,
    max_range_km: float,
    az_step_deg: float,
    dem_product_override: str | None = None,
) -> dict:
    # format_version is part of the LRU key per CONTRACTS §5 (never serve legacy v1 entries).
    assert format_version == FORMAT_VERSION
    return _run_engine(dem_file, lat_r, lon_r, height_m, max_range_km, az_step_deg, dem_product_override)


@contextlib.asynccontextmanager
async def _lifespan(_app: FastAPI):
    """With DEM_URL set and no DEM on disk, download it in the background; /horizon answers busy until it is ready."""
    dem_fetch.start_background_fetch()
    yield


app = FastAPI(title="CeyNova horizon service", lifespan=_lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins(),
    allow_methods=["GET"],
    allow_headers=[],
)


@app.get("/health")
def health() -> dict:
    """Cheap on purpose, so a pre-demo ping to wake a sleeping free instance is quick."""
    return {"status": "ok", "dem": dem_name()}


@app.get("/horizon")
def horizon(
    lat: str | None = None,
    lon: str | None = None,
    height_m: str = str(DEFAULT_HEIGHT_M),
    max_range_km: str | None = None,
    az_step_deg: str = str(DEFAULT_AZ_STEP_DEG),
):
    """Compute a terrain horizon profile (format 2) at rounded (lat, lon). CONTRACTS §5."""
    try:
        lat_val = _parse_finite(lat, "lat")
        lon_val = _parse_finite(lon, "lon")
        height_val = _parse_finite(height_m, "height_m")
        default_range = os.environ.get("MAX_RANGE_KM", str(DEFAULT_MAX_RANGE_KM))
        range_val = _parse_finite(max_range_km if max_range_km is not None else default_range, "max_range_km")
        step_val = _parse_finite(az_step_deg, "az_step_deg")
    except ValueError as exc:
        return _error(400, "bad_parameters", str(exc))

    if not (-90.0 <= lat_val <= 90.0):
        return _error(400, "bad_parameters", "lat must be between -90 and 90 degrees.")
    if not (-180.0 <= lon_val <= 180.0):
        return _error(400, "bad_parameters", "lon must be between -180 and 180 degrees.")
    if not (0.0 <= height_val <= 1000.0):
        return _error(400, "bad_parameters", "height_m must be between 0 and 1000 metres.")
    if not (0.0 < range_val <= 500.0):
        return _error(400, "bad_parameters", "max_range_km must be between 0 and 500 km.")
    if step_val <= 0.0:
        return _error(400, "bad_parameters", "az_step_deg must be positive.")
    n_rays = round(360.0 / step_val)
    if n_rays < 1 or abs(n_rays * step_val - 360.0) > 1e-9:
        return _error(400, "bad_parameters", "az_step_deg must evenly divide 360 degrees.")

    lat_r = _round_coord(lat_val)
    lon_r = _round_coord(lon_val)

    dem_product_override: str | None = None
    if lat_val <= BACKEND_MAX_LAT_DEG:
        dem_file = dem_path()
        if dem_file is None:
            return _error(503, "busy", f"Terrain unavailable: {dem_fetch.status()}.")
    else:
        try:
            patches.source_for(lat_r)
        except ValueError as exc:
            return _error(422, "outside_dem", str(exc))
        try:
            dem_file, dem_product_override = _ensure_patch(lat_r, lon_r)
        except Exception as exc:
            return _error(503, "busy", f"Remote terrain patch unavailable: {exc}")

    try:
        profile = _cached_horizon(
            FORMAT_VERSION,
            str(dem_file),
            lat_r,
            lon_r,
            float(height_val),
            float(range_val),
            float(step_val),
            dem_product_override,
        )
    except Exception as exc:
        msg = str(exc)
        if type(exc).__name__ == "OutsideDem" or (
            isinstance(exc, ValueError) and ("outside_dem" in msg.lower() or "outside the dem" in msg.lower())
        ):
            return _error(422, "outside_dem", msg)
        return _error(503, "busy", f"Horizon calculation unavailable: {msg}")

    return dict(profile)
