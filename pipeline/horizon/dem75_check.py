"""Is the 75°S 30 m LOLA DEM suitable for an IM-1 terrain horizon? (T5.8; Part02 open items, Part03 DEM-edge rule.)

    python -m pipeline.horizon.dem75_check     # needs the 20 m DEM locally and internet access; writes pipeline/reports/im1_dem75_check.md

The 75°S file (PGDA product 90) is 2.8 GB, so it is read remotely through GDAL's /vsicurl/: the file is a tiled,
compressed GeoTIFF with overviews, so only the blocks the checks touch are fetched. Nothing is downloaded to disk.

Checks:
1. Metadata of the 75°S file against the 20 m file (CRS, value scale and offset, no-data, processing history).
2. Ground heights of both DEMs on a grid around IM-1 where both have data (the 80°S seam region).
3. Whether every 150 km ray from IM-1 stays inside the 75°S file's extent.
4. The full IM-1 horizon from the 30 m DEM against the 20 m one, on the rays the 20 m DEM can complete.

IM-1 stays geometric whatever this finds: the contract has no 30 m tier, and a terrain result needs validation (T5.8 done-when).
"""
from __future__ import annotations

import datetime
import json
import os
import pathlib
import sys

import numpy as np

from pipeline.horizon import dem as dm
from pipeline.horizon import generate as gen
from pipeline.horizon import horizon as hz

ROOT = gen.ROOT
URL_75 = "https://pgda.gsfc.nasa.gov/data/LOLA_20mpp/LDEM_75S_30MPP_ADJ.TIF"
BYTES_75 = 2_802_850_273  # Content-Length from the server, 2026-11-15
REPORT = ROOT / "pipeline" / "reports" / "im1_dem75_check.md"
SITE_ID = "im1_odysseus"
HEIGHT_M = 2.0  # medium class (example value, data/lander_classes.json)
RANGE_KM = 150.0
GRID_HALF_KM, GRID_STEP_KM = 10.0, 1.0


def gdal_env() -> None:
    """Settings so /vsicurl/ fetches only the file itself, with a browser-like user agent (the server rejects some clients)."""
    os.environ.setdefault("GDAL_DISABLE_READDIR_ON_OPEN", "EMPTY_DIR")
    os.environ.setdefault("CPL_VSIL_CURL_ALLOWED_EXTENSIONS", ".TIF")
    os.environ.setdefault("GDAL_HTTP_USERAGENT", "Mozilla/5.0")


def metadata(dem: dm.RasterioDem) -> dict:
    ds = dem._base
    return {"size": (ds.width, ds.height), "res_m": dem.res_m, "bounds": dem.bounds, "sphere_m": ds.crs.to_dict().get("R") or _sphere(ds.crs),
            "scale": ds.scales[0], "offset": ds.offsets[0], "nodata": ds.nodata, "units": ds.units[0], "history": ds.tags().get("NC_GLOBAL#history"),
            "z_range": ds.tags().get("z#actual_range"), "overviews": list(ds.overviews(1)), "blocks": ds.block_shapes[0]}


def _sphere(crs) -> float | None:
    wkt = crs.to_wkt()
    i = wkt.find("SPHEROID[")
    return float(wkt[i:].split(",")[1]) if i >= 0 else None


def height_diffs(a: dm.Dem, b: dm.Dem, lat: float, lon: float) -> np.ndarray:
    """b minus a ground height (m) on a grid around (lat, lon), where both have data. Bilinear, as the engine samples."""
    ks = np.arange(-GRID_HALF_KM, GRID_HALF_KM + 1e-9, GRID_STEP_KM) * 1000.0
    sx, sy = hz.project_lonlat(a.crs, np.array([lon]), np.array([lat]))
    out = []
    for dx in ks:
        for dy in ks:
            x, y = float(sx[0]) + dx, float(sy[0]) + dy
            try:
                out.append(hz.site_height(b, x, y) - hz.site_height(a, x, y))
            except dm.OutsideDem:
                continue
    return np.array(out)


def rays_inside(dem: dm.Dem, lat: float, lon: float, n: int = 720, range_km: float = RANGE_KM) -> int:
    """How many of n rays end, at range_km, inside the DEM's extent (extent only; data gaps are found by the horizon run)."""
    az = np.arange(n) * (360.0 / n)
    lat2, lon2 = hz.destination_points(lat, lon, az, np.array([range_km * 1000.0]))
    X, Y = hz.project_lonlat(dem.crs, lon2.ravel(), lat2.ravel())
    left, bottom, right, top = dem.bounds
    return int(np.sum((X >= left) & (X <= right) & (Y >= bottom) & (Y <= top)))


def compare_horizons(h20: hz.HorizonResult, h30: hz.HorizonResult) -> dict:
    """30 m minus 20 m horizon (degrees) on the azimuths valid in both."""
    both = (h20.valid == 1) & (h30.valid == 1)
    d = (h30.elevation_deg - h20.elevation_deg)[both]
    return {"n_both": int(both.sum()), "max_abs": float(np.max(np.abs(d))) if d.size else float("nan"),
            "mean": float(np.mean(d)) if d.size else float("nan"), "median_abs": float(np.median(np.abs(d))) if d.size else float("nan")}


def stats(d: np.ndarray) -> str:
    if d.size == 0:
        return "no shared points"
    return f"{d.size} points: mean {d.mean():+.2f} m, median |d| {np.median(np.abs(d)):.2f} m, max |d| {np.max(np.abs(d)):.2f} m"


def main() -> int:
    gdal_env()
    site = next(s for s in json.loads(gen.SITES_PATH.read_text(encoding="utf-8")) if s["id"] == SITE_ID)
    lat, lon = site["lat_deg"], site["lon_deg_east"]
    with dm.RasterioDem(gen.DEM_PATH) as d20, dm.RasterioDem(f"/vsicurl/{URL_75}") as d30:
        m20, m30 = metadata(d20), metadata(d30)
        diffs = height_diffs(d20, d30, lat, lon)
        inside30, inside20 = rays_inside(d30, lat, lon), rays_inside(d20, lat, lon)
        h20 = hz.compute_horizon(d20, lat, lon, height_m=HEIGHT_M, max_range_km=RANGE_KM)
        h30 = hz.compute_horizon(d30, lat, lon, height_m=HEIGHT_M, max_range_km=RANGE_KM)
        cmp = compare_horizons(h20, h30)
    same_family = (m20["sphere_m"] == m30["sphere_m"] and m20["scale"] == m30["scale"] == 1.0 and m20["offset"] == m30["offset"] == 0.0
                   and "1000.0 MUL" in (m30["history"] or ""))
    lines = [
        "# 75°S 30 m DEM for IM-1 (T5.8)",
        "",
        f"Generated {datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')} by `python -m pipeline.horizon.dem75_check`. Do not edit by hand.",
        "",
        f"IM-1 Odysseus (`{SITE_ID}`): {lat}°, {lon}° E ({site['coord_kind']}, `{site['coord_source']}`; verified={site['verified']}).",
        f"75°S file: `{URL_75}`, {BYTES_75:,} bytes (server Content-Length), read remotely with GDAL /vsicurl/; not downloaded.",
        "",
        "## 1. Metadata",
        "",
        "| | 20 m (`LDEM_80S_20MPP_ADJ`) | 30 m (`LDEM_75S_30MPP_ADJ`) |",
        "|---|---|---|",
    ]
    for k in ("size", "res_m", "bounds", "sphere_m", "scale", "offset", "nodata", "units", "history", "z_range", "overviews", "blocks"):
        lines.append(f"| {k} | `{m20[k]}` | `{m30[k]}` |")
    lines += ["", f"Same product family (same 1737.4 km sphere CRS, scale 1, offset 0, km grid × 1000): **{'yes' if same_family else 'no'}**. "
              "Neither band carries a vertical-datum tag; the 30 m file inherits the same 1737.4 km reference argument as the 20 m one (Part03).", "",
              "## 2. Ground heights around IM-1 (the 80°S seam region)", "",
              f"30 m minus 20 m, bilinear, on a {2 * GRID_HALF_KM:g} km square grid every {GRID_STEP_KM:g} km centred on IM-1, where both have data: {stats(diffs)}.",
              f"At IM-1 itself: 20 m {h20.site_height_m:.2f} m, 30 m {h30.site_height_m:.2f} m above the 1737.4 km sphere.", "",
              "## 3. Coverage of a 150 km horizon", "",
              f"Rays ending inside the file's extent at {RANGE_KM:g} km: 20 m {inside20}/720, 30 m {inside30}/720.",
              f"Complete rays from the horizon runs (data all the way to {RANGE_KM:g} km): 20 m {int(h20.valid.sum())}/720, 30 m {int(h30.valid.sum())}/720.", "",
              "## 4. IM-1 horizon, 30 m against 20 m", "",
              f"Observer {HEIGHT_M:g} m above ground (medium class, example value). On the {cmp['n_both']} azimuths complete in both: "
              f"30 m minus 20 m horizon mean {cmp['mean']:+.3f}°, median |d| {cmp['median_abs']:.3f}°, max |d| {cmp['max_abs']:.3f}°.",
              f"Horizon range: 20 m (valid rays) {np.min(h20.elevation_deg[h20.valid == 1]):.2f} to {np.max(h20.elevation_deg[h20.valid == 1]):.2f}°; "
              f"30 m {np.min(h30.elevation_deg[h30.valid == 1]):.2f} to {np.max(h30.elevation_deg[h30.valid == 1]):.2f}°. Cells read: 20 m {h20.cells_read:,}, 30 m {h30.cells_read:,}.", "",
              "## Conclusion", "",
              "- IM-1 **stays geometric** in `sites.json` (T5.8 done-when). The contract has no 30 m tier (`terrain_20m`, `terrain_80m`, `geometric`), and the",
              "  comparison above is a consistency check, not a validation against an independent source.",
              "- What a terrain IM-1 would need: a contract change for a 30 m tier (owner P3, team approval), a local copy of the 2.8 GB file, and an independent",
              "  check (for example PGDA product 69's Earth-visibility map at IM-1) before the badge says terrain-aware.", ""]
    REPORT.write_text("\n".join(lines), encoding="utf-8")
    print(REPORT.relative_to(ROOT))
    print(f"seam: {stats(diffs)}; complete rays 20 m {int(h20.valid.sum())}, 30 m {int(h30.valid.sum())}; horizon diff {cmp}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
