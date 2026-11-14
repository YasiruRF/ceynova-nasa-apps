"""Horizon profile files: data/horizon/<site>_<class>.json (docs/CONTRACTS.md section 4).

    {"format": 2, "site_id": ..., "lander_class": ..., "ground_elevation_m": ..., "observer_height_m": ..., "lat_deg": ..., "lon_deg_east": ...,
     "az_step_deg": 0.5, "az_zero": "north", "az_direction": "clockwise", "n": 720,
     "elevation_deg": [...], "valid": [...], "max_range_km": 150, "partial": false,
     "dem": {"product": ..., "resolution_m": ..., "frame": "MOON_ME", "retrieved_utc": ...},
     "method": "great-circle ray march, curvature included", "generated_utc": ...}

`elevation_deg[i]` is the horizon elevation at azimuth i * az_step (clockwise from north). `valid[i]` is 0 where the ray left the DEM
before max_range_km. At an invalid azimuth the number is the largest angle found before the ray left the DEM, a lower bound that
must be treated as unknown; it is never 0-filled and never NaN or null. A site where any azimuth has no sample at all gets no file.

Ground elevation is relative to the 1737.4 km sphere; observer height is above
that ground. Geometry needs their sum. No SPICE or rasterio is needed here;
the backend can reuse this serializer. Legacy format 1 requires regeneration.
"""
from __future__ import annotations

import datetime
import json
import math
import pathlib
import re

import numpy as np

FORMAT_VERSION = 2
METHOD = "great-circle ray march, curvature included"
LANDER_CLASSES = ("small", "medium", "large")
KEYS = ["format", "site_id", "lander_class", "ground_elevation_m", "observer_height_m", "lat_deg", "lon_deg_east", "az_step_deg", "az_zero", "az_direction", "n",
        "elevation_deg", "valid", "max_range_km", "partial", "dem", "method", "generated_utc"]
DEM_KEYS = ["product", "resolution_m", "frame", "retrieved_utc"]
ELEVATION_DECIMALS = 5  # 1e-5 degree is 0.04 arcsecond, far below any margin


def iso_now() -> str:
    return datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def finite_number(value) -> bool:
    return not isinstance(value, bool) and isinstance(value, (int, float)) and math.isfinite(value)


def build_profile(result, site_id: str, lander_class: str, dem_product: str, dem_retrieved: str, generated_utc: str | None = None) -> dict:
    """Make the file content from a HorizonResult (pipeline/horizon/horizon.py). Raises ValueError if any azimuth has no sample."""
    if lander_class not in LANDER_CLASSES:
        raise ValueError(f"lander class must be one of {LANDER_CLASSES}")
    ground = getattr(result, "site_height_m", None)
    observer = getattr(result, "observer_height_m", None)
    if not finite_number(ground):
        raise ValueError("ground_elevation_m must come from a finite numeric result.site_height_m")
    if not finite_number(observer) or observer < 0:
        raise ValueError("observer_height_m must be a finite nonnegative number")
    if not math.isfinite(ground + observer):
        raise ValueError("total observer altitude must be finite")
    elevation = np.asarray(result.elevation_deg, dtype=np.float64)
    if not np.isfinite(elevation).all():
        raise ValueError("an azimuth has no sample at all (the ray left the DEM before its first step): the site is too close to the DEM edge for a profile file (outside_dem)")
    return {
        "format": FORMAT_VERSION,
        "site_id": site_id,
        "lander_class": lander_class,
        "ground_elevation_m": float(ground),  # preserve the engine's precision; do not round like horizon angles
        "observer_height_m": float(observer),
        "lat_deg": float(result.lat_deg),
        "lon_deg_east": float(result.lon_deg_east),
        "az_step_deg": float(result.az_step_deg),
        "az_zero": "north",
        "az_direction": "clockwise",
        "n": int(result.n),
        "elevation_deg": [round(float(x), ELEVATION_DECIMALS) for x in elevation],
        "valid": [int(v) for v in result.valid],
        "max_range_km": float(result.max_range_km),
        "partial": bool(result.partial),
        "dem": {"product": dem_product, "resolution_m": float(result.dem_resolution_m), "frame": "MOON_ME", "retrieved_utc": dem_retrieved},
        "method": METHOD,
        "generated_utc": generated_utc or iso_now(),
    }


def validate_profile(doc: dict) -> list[str]:
    """Problems with a profile against CONTRACTS section 4. An empty list means valid."""
    problems: list[str] = []
    if not isinstance(doc, dict):
        return ["the file is not a JSON object"]
    if type(doc.get("format")) is not int or doc["format"] != FORMAT_VERSION:
        return [f"format must be {FORMAT_VERSION}; legacy terrain profiles require regeneration with ground elevation"]
    if list(doc.keys()) != KEYS:
        return [f"keys differ from CONTRACTS section 4: {list(doc.keys())}"]
    if not isinstance(doc["site_id"], str) or not doc["site_id"]:
        problems.append("site_id must be a non-empty string")
    if doc["lander_class"] not in LANDER_CLASSES:
        problems.append(f"lander_class must be one of {LANDER_CLASSES}")
    if not finite_number(doc["ground_elevation_m"]):
        problems.append("ground_elevation_m must be a finite number (negative elevations are valid)")
    if not finite_number(doc["observer_height_m"]) or doc["observer_height_m"] < 0:
        problems.append("observer_height_m must be a finite number of at least 0")
    if (finite_number(doc["ground_elevation_m"]) and finite_number(doc["observer_height_m"])
            and not math.isfinite(doc["ground_elevation_m"] + doc["observer_height_m"])):
        problems.append("total observer altitude must be finite")
    if not (-90.0 <= doc["lat_deg"] <= 90.0) or not (-180.0 <= doc["lon_deg_east"] <= 180.0):
        problems.append("latitude or longitude out of range")
    if doc["az_zero"] != "north" or doc["az_direction"] != "clockwise":
        problems.append("azimuth must be zero at north and clockwise")
    n = doc["n"]
    if not isinstance(n, int) or n < 1 or abs(n * doc["az_step_deg"] - 360.0) > 1e-9:
        problems.append("n times az_step_deg must equal 360")
        return problems
    for key in ("elevation_deg", "valid"):
        if not isinstance(doc[key], list) or len(doc[key]) != n:
            problems.append(f"{key} must be a list of exactly n = {n} entries")
            return problems
    elev = doc["elevation_deg"]
    if any(isinstance(x, bool) or not isinstance(x, (int, float)) or not math.isfinite(x) for x in elev):
        problems.append("elevation_deg must hold finite numbers only (no NaN, no null, no infinity)")
    elif any(not -90.0 <= x <= 90.0 for x in elev):
        problems.append("elevation_deg has a value outside -90 to 90 degrees")
    if any(v not in (0, 1) or isinstance(v, bool) for v in doc["valid"]):
        problems.append("valid must hold only 0 and 1")
    elif doc["partial"] != (0 in doc["valid"]):
        problems.append("partial must be true exactly when some valid entry is 0")
    if not isinstance(doc["max_range_km"], (int, float)) or doc["max_range_km"] <= 0:
        problems.append("max_range_km must be positive")
    dem = doc["dem"]
    if not isinstance(dem, dict) or list(dem.keys()) != DEM_KEYS:
        problems.append(f"dem must have the keys {DEM_KEYS}")
    else:
        if dem["frame"] != "MOON_ME":
            problems.append("dem.frame must be MOON_ME")
        if not isinstance(dem["resolution_m"], (int, float)) or dem["resolution_m"] <= 0:
            problems.append("dem.resolution_m must be positive")
        if not dem["product"] or not re.match(r"^\d{4}-\d{2}-\d{2}", str(dem["retrieved_utc"])):
            problems.append("dem.product and an ISO dem.retrieved_utc are required")
    if doc["method"] != METHOD:
        problems.append("method text differs from the contract")
    if not re.match(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$", str(doc["generated_utc"])):
        problems.append("generated_utc must be an ISO 8601 UTC time")
    return problems


def dumps(doc: dict) -> str:
    """JSON text with one key per line and each array on one line: readable in a diff and small."""
    lines = []
    for k, v in doc.items():
        lines.append(f'  {json.dumps(k)}: {json.dumps(v, separators=(", ", ": "))}')
    return "{\n" + ",\n".join(lines) + "\n}\n"


def write_profile(path: pathlib.Path, doc: dict) -> None:
    problems = validate_profile(doc)
    if problems:
        raise ValueError("not writing an invalid profile: " + "; ".join(problems))
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(dumps(doc), encoding="utf-8", newline="\n")


def read_profile(path: pathlib.Path) -> dict:
    doc = json.loads(path.read_text(encoding="utf-8"))
    problems = validate_profile(doc)
    if problems:
        raise ValueError(f"terrain data unavailable ({path.name}): " + "; ".join(problems))
    return doc
