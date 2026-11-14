"""Real-data check of the horizon engine (T1.5): cost, the overview shortcut, the DEM edge, and the height reference.

    python -m pipeline.horizon.check        # run from the repository root; writes pipeline/reports/horizon_check.md

It runs the engine on the real LOLA DEMs (data/dem/) at the Shackleton rim point from T1.2 and at a few sites near the DEM
edge, and records what it measures. Nothing here is a claim about terrain-aware correctness at other sites; that is T1.6 and
T6.1. Heights are metres above the 1737.4 km sphere (assumption, supported in docs/Part03_Fidelity_and_Horizon.md).
"""
from __future__ import annotations

import datetime
import pathlib
import sys
import time

import numpy as np

from pipeline.horizon import dem as dm
from pipeline.horizon import horizon as hz

ROOT = pathlib.Path(__file__).resolve().parent.parent.parent
DEM_20 = ROOT / "data" / "dem" / "LDEM_80S_20MPP_ADJ.TIF"
DEM_80 = ROOT / "data" / "dem" / "LDEM_80S_80MPP_ADJ.TIF"
TILE_04 = ROOT / "data" / "dem" / "Site04_final_adj_5mpp_surf.tif"
REPORT_PATH = ROOT / "pipeline" / "reports" / "horizon_check.md"
RIM = (-89.77978, -156.36202)  # T1.2 / T1.4 Shackleton rim point (lat, east lon)
EDGE_SITES = [
    ("80.5 S, 0 E (inside the circle, 15 km from its edge)", -80.5, 0.0),
    ("IM-1 touchdown (docs: LROC/NASA)", -80.13, 1.44),
    ("IM-2 touchdown (docs: LROC)", -84.7906, 29.1957),
    ("Shackleton rim point (T1.2)", RIM[0], RIM[1]),
]
SCAN_LONS = [0.0, 90.0, 180.0, -90.0, 29.1957, 45.0]
DEM_HALF_WIDTH_M = 304_000.0


def edge_scan(d: dm.Dem, lon: float) -> tuple[float | None, float | None]:
    """Walk north along a meridian: (last latitude with data, first latitude without), degrees."""
    last = first_bad = None
    for lat in np.arange(-84.8, -75.0, 0.02):
        x, y = hz.project_lonlat(d.crs, np.array([lon]), np.array([lat]))
        try:
            hz.site_height(d, float(x[0]), float(y[0]))
            last = float(lat)
        except dm.OutsideDem:
            first_bad = float(lat)
            break
    return last, first_bad


def ring_statistics(path: pathlib.Path) -> list[dict]:
    """Terrain character in rings around the pole, from the coarsest overview of the 20 m DEM."""
    import rasterio

    with rasterio.open(path, overview_level=5) as ds:  # 1280 m cells
        z = ds.read(1).astype(np.float64)
        cell, left, top = ds.res[0], ds.bounds.left, ds.bounds.top
    n = z.shape[0]
    xs, ys = left + (np.arange(n) + 0.5) * cell, top - (np.arange(n) + 0.5) * cell
    X, Y = np.meshgrid(xs, ys)
    rho = np.hypot(X, Y) / 1000.0
    lat = -90 + 2 * np.degrees(np.arctan(rho / (2 * hz.R_M / 1000.0)))
    gy, gx = np.gradient(z, cell)
    slope = np.degrees(np.arctan(np.hypot(gx, gy)))
    out = []
    for a, b in [(250, 280), (280, 304), (304, 330), (330, 360), (360, 400), (400, 440)]:
        m = (rho >= a) & (rho < b)
        out.append({"from_km": a, "to_km": b, "lat_hi": float(lat[m].max()), "lat_lo": float(lat[m].min()), "nan": float(np.isnan(z[m]).mean()),
                    "slope": float(np.nanmean(slope[m])), "height": float(np.nanmean(z[m])), "cells": int(m.sum())})
    return out


def run() -> dict:
    r: dict = {"generated_utc": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")}
    with dm.RasterioDem(DEM_20) as d20:
        t = time.time()
        full = hz.compute_horizon(d20, *RIM, height_m=2.0, max_range_km=150.0)
        r["full_20m"] = {"seconds": time.time() - t, "cells": full.cells_read, "bands": full.bands, "valid": int(full.valid.sum()), "n": full.n,
                         "h_min": float(full.elevation_deg.min()), "h_max": float(full.elevation_deg.max()), "h_mean": float(full.elevation_deg.mean()),
                         "az_max": float(full.azimuth_deg[int(np.argmax(full.elevation_deg))]), "site_height": full.site_height_m,
                         "dem_cells": d20._base.width * d20._base.height}
        a = hz.compute_horizon(d20, *RIM, height_m=2.0, max_range_km=40.0)
        b = hz.compute_horizon(d20, *RIM, height_m=2.0, max_range_km=40.0, max_factor=1)
        diff = np.abs(a.elevation_deg - b.elevation_deg)
        r["overview"] = {"max": float(diff.max()), "mean": float(diff.mean()), "cells_overview": a.cells_read, "cells_full": b.cells_read}
        r["scan_20"] = {lon: edge_scan(d20, lon) for lon in SCAN_LONS}
        r["edge_20"] = {name: hz.compute_horizon(d20, lat, lon, height_m=2.0, max_range_km=150.0) for name, lat, lon in EDGE_SITES}
    with dm.RasterioDem(DEM_80) as d80:
        t = time.time()
        r80 = hz.compute_horizon(d80, *RIM, height_m=2.0, max_range_km=150.0)
        dd = np.abs(r80.elevation_deg - full.elevation_deg)
        r["dem80"] = {"seconds": time.time() - t, "cells": r80.cells_read, "bands": r80.bands, "max": float(dd.max()), "mean": float(dd.mean()), "median": float(np.median(dd))}
        r["edge_80"] = {name: hz.compute_horizon(d80, lat, lon, height_m=2.0, max_range_km=150.0) for name, lat, lon in EDGE_SITES}
    r["rings"] = ring_statistics(DEM_20)
    if TILE_04.exists():
        import rasterio

        from pipeline.first_result import polar_stereo_closed_form

        x, y = polar_stereo_closed_form(RIM[1], RIM[0])
        with rasterio.open(TILE_04) as ds:
            w = dm.Window(ds.read(1).astype(np.float64), ds.bounds.left, ds.bounds.top, ds.res[0])
        r["height_5m"] = dm.bilinear_at(w, x, y)
    return r


def render_report(r: dict) -> str:
    L: list[str] = []
    add = L.append
    f, o, d8 = r["full_20m"], r["overview"], r["dem80"]
    add("# Horizon engine check on the real DEMs (T1.5)")
    add("")
    add(f"Generated {r['generated_utc']} by `python -m pipeline.horizon.check`. Do not edit by hand; rerun the script. Timings vary by machine.")
    add("")
    add(f"Test point: the Shackleton rim point from T1.2 (latitude {RIM[0]}, east longitude {RIM[1]}), observer height 2 m, 720 azimuths (0.5 degree step), 150 km range unless said otherwise.")
    add("")
    add("## 1. Cost and result on the 20 m DEM")
    add("")
    add(f"- One complete horizon took **{f['seconds']:.1f} s** and read **{f['cells']:,} cells**, {100 * f['cells'] / f['dem_cells']:.1f} percent of the {f['dem_cells']:,} cells in the file. The whole DEM is never loaded.")
    add("- Resolution levels used (factor, nearest and farthest distance in metres): " + ", ".join(f"{b[0]}x ({b[1]:.0f} to {b[2]:.0f})" for b in f["bands"]) + ".")
    add(f"- {f['valid']} of {f['n']} azimuths valid. Horizon elevation ranges from {f['h_min']:.2f} to {f['h_max']:.2f} degrees (mean {f['h_mean']:.2f}); the highest is toward azimuth {f['az_max']:.1f}.")
    add(f"- Surface height at the site from the 20 m DEM: {f['site_height']:.1f} m" + (f"; from the 5 m Site04 tile: {r['height_5m']:.1f} m (two independent products)." if "height_5m" in r else "."))
    add("")
    add("## 2. Using overviews instead of full resolution")
    add("")
    add(f"Out to 40 km, with overviews against forced full resolution: largest difference **{o['max']:.4f} degrees**, mean {o['mean']:.5f} degrees; cells read {o['cells_overview']:,} against {o['cells_full']:,}. One point only; the range sensitivity belongs to T6.1.")
    add("")
    add("## 3. The 80 m DEM against the 20 m DEM at the same point")
    add("")
    add(f"Largest difference **{d8['max']:.2f} degrees**, mean {d8['mean']:.3f}, median {d8['median']:.3f}. The 80 m result took {d8['seconds']:.1f} s and read {d8['cells']:,} cells. The cause was not investigated; a coarser grid smoothing narrow ridges is the likely reason, but that is a guess. It bears on the 0.5 degree margin of the 80 m tier (T6.1 tunes the margins).")
    add("")
    add("## 4. Where the DEM data ends")
    add("")
    add("Walking north along a meridian, the last latitude that still has data and the first that does not (the 20 m DEM; scanned to 75 S):")
    add("")
    add("| East longitude | Data continues to (latitude) | First missing at |")
    add("|---|---|---|")
    for lon, (last, bad) in r["scan_20"].items():
        add(f"| {lon:g} | {last:.2f} | {('%.2f' % bad) if bad is not None else 'none up to 75 S'} |")
    add("")
    add(f"The file is a square of ±{DEM_HALF_WIDTH_M / 1000:.0f} km around the pole and the data fills it, so along the four map axes the data stops at 80.0 S, but elsewhere it continues further north. Terrain character in rings around the pole (coarse overview of the 20 m DEM):")
    add("")
    add("| Ring from the pole (km) | Latitude range | Missing cells | Mean slope (deg) | Mean height (m) | Cells |")
    add("|---|---|---|---|---|---|")
    for g in r["rings"]:
        add(f"| {g['from_km']} to {g['to_km']} | {g['lat_hi']:.2f} to {g['lat_lo']:.2f} | {g['nan']:.3f} | {g['slope']:.2f} | {g['height']:.0f} | {g['cells']:,} |")
    add("")
    add("The 80 S circle is at 304 km. There is no gap and no step across it, and the slope statistics are similar on both sides, so the data beyond the circle looks like terrain and not filler. **Its origin and quality are unverified.**")
    add("")
    add("## 5. Rays that leave the DEM (150 km range)")
    add("")
    add("| Site | 80 m DEM: valid of 720 | 20 m DEM: valid of 720 | Partial | Rays with no sample (NaN) |")
    add("|---|---|---|---|---|")
    for name in r["edge_80"]:
        a, b = r["edge_80"][name], r["edge_20"][name]
        add(f"| {name} | {int(a.valid.sum())} | {int(b.valid.sum())} | {'yes' if b.partial else 'no'} | {int(np.isnan(b.elevation_deg).sum())} |")
    add("")
    add("An invalid azimuth keeps the largest angle found before the ray left the DEM (a lower bound), or NaN when it left before the first sample. It is never filled with 0.")
    add("")
    return "\n".join(L)


def main() -> int:
    missing = [p.name for p in (DEM_20, DEM_80) if not p.exists()]
    if missing:
        print("Missing DEM files:", ", ".join(missing), "(docs/Prerequisites.md section 3)")
        return 2
    text = render_report(run())
    REPORT_PATH.parent.mkdir(parents=True, exist_ok=True)
    REPORT_PATH.write_text(text, encoding="utf-8", newline="\n")
    print(f"Wrote {REPORT_PATH.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
