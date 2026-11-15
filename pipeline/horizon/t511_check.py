"""Checks for the T5.11 terrain (60 m tier and the new 20 m Artemis III sites).

    python -m pipeline.horizon.t511_check     # needs the patches, the 20 m DEM and internet; writes pipeline/reports/t511_terrain_check.md

1. Seam: SLDEM2015 against the LOLA 60 S DEM (LDEM_60S_60MPP_ADJ) where both have data (the 60 S DEM's square reaches
   about 48.5 S at its corners). Ground heights on a grid; this tests georeferencing, km-to-m conversion and datum together.
2. Polar 60 m against 20 m: IM-1 and PCB01 horizons from their 60 m patches against the 20 m DEM on the rays the 20 m DEM completes.
3. New 20 m Artemis III sites inside product 69's 85 S square: our 2024-2040 Sun/Earth visibility against NASA PGDA product 69.
4. Every T5.11 horizon file: valid count and range.

These are consistency checks between NASA products, not validation against an independent measurement.
"""
from __future__ import annotations

import datetime
import json
import os
import sys
from concurrent.futures import ThreadPoolExecutor

import numpy as np

from pipeline.horizon import dem as dm
from pipeline.horizon import dem75_check as d75
from pipeline.horizon import generate as gen
from pipeline.horizon import horizon as hz
from pipeline.horizon import patches as pt
from pipeline.validation import product69_compare as p69

ROOT = gen.ROOT
REPORT = ROOT / "pipeline" / "reports" / "t511_terrain_check.md"
SEAM_POINTS = [(-57.0, 45.0), (-57.0, 135.0), (-57.0, 225.0), (-57.0, 315.0)]  # towards the 60 S DEM's four corners
SEAM_HALF_DEG, SEAM_STEP_DEG = 0.5, 0.125


def sldem_height(reader: pt.RangeReader, lat: float, lon360: float) -> float:
    """SLDEM2015 512 px/deg height (m) at the cell containing (lat, lon): one 4-byte range read."""
    # The tile that contains the point (half-open boxes), so a point on a tile edge is read from the tile it starts.
    t = next(t for t in pt.tiles(512) if t["lat_min"] <= lat < t["lat_max"] and t["lon_w"] <= lon360 < t["lon_e"])
    row = int((t["lat_max"] - lat) * 512)
    col = int((lon360 - t["lon_w"]) * 512)
    raw = reader.get(pt.SLDEM_DIR + t["name"], (row * t["samples"] + col) * 4, 4)
    return float(np.frombuffer(raw, dtype="<f4")[0]) * 1000.0


def seam(reader: pt.RangeReader) -> list[dict]:
    import rasterio
    out = []
    with rasterio.open(f"/vsicurl/{pt.LDEM60_URL}") as ds:
        for la0, lo0 in SEAM_POINTS:
            pts = []
            for la in np.arange(la0 - SEAM_HALF_DEG, la0 + SEAM_HALF_DEG + 1e-9, SEAM_STEP_DEG):
                for lo in np.arange(lo0 - SEAM_HALF_DEG, lo0 + SEAM_HALF_DEG + 1e-9, SEAM_STEP_DEG):
                    x, y = hz.project_lonlat(ds.crs, np.array([lo if lo <= 180 else lo - 360]), np.array([la]))
                    r, c = ds.index(float(x[0]), float(y[0]))
                    if not (0 <= r < ds.height and 0 <= c < ds.width):
                        continue
                    z60 = float(ds.read(1, window=((r, r + 1), (c, c + 1)))[0, 0])
                    if np.isfinite(z60):
                        pts.append((float(la), float(lo) % 360.0, z60))
            with ThreadPoolExecutor(pt.THREADS) as ex:
                zs = list(ex.map(lambda q: sldem_height(reader, q[0], q[1]), pts))
            d = np.array([z - q[2] for z, q in zip(zs, pts)])
            out.append({"at": (la0, lo0), "n": int(d.size), "median": float(np.median(d)) if d.size else float("nan"),
                        "median_abs": float(np.median(np.abs(d))) if d.size else float("nan"),
                        "p90_abs": float(np.percentile(np.abs(d), 90)) if d.size else float("nan")})
    return out


def polar_vs_20m(site: dict) -> dict:
    with dm.RasterioDem(gen.DEM_PATH) as d20, dm.RasterioDem(pt.PATCH_DIR / f"{site['id']}.tif") as d60:
        h20 = hz.compute_horizon(d20, site["lat_deg"], site["lon_deg_east"], height_m=2.0, max_range_km=150.0)
        h60 = hz.compute_horizon(d60, site["lat_deg"], site["lon_deg_east"], height_m=2.0, max_range_km=150.0)
    return {"valid20": int(h20.valid.sum()), "valid60": int(h60.valid.sum()), "ground20": h20.site_height_m, "ground60": h60.site_height_m,
            **d75.compare_horizons(h20, h60), "max60": float(h60.elevation_deg.max())}


def main() -> int:
    os.environ.setdefault("GDAL_DISABLE_READDIR_ON_OPEN", "EMPTY_DIR")
    os.environ.setdefault("CPL_VSIL_CURL_ALLOWED_EXTENSIONS", ".TIF")
    os.environ.setdefault("GDAL_HTTP_USERAGENT", "Mozilla/5.0")
    sites = json.loads(gen.SITES_PATH.read_text(encoding="utf-8"))
    by = {s["id"]: s for s in sites}
    seam_rows = seam(pt.RangeReader())
    polar = {sid: polar_vs_20m(by[sid]) for sid in ("im1_odysseus", "peak_near_cabeus_b_pcb01")}
    L = ["# T5.11 terrain checks", "",
         f"Generated {datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')} by `python -m pipeline.horizon.t511_check`. Do not edit by hand.", "",
         "Consistency checks between NASA products, not validation against an independent measurement.", "",
         "## 1. Seam: SLDEM2015 (512 px/deg) minus LOLA LDEM_60S_60MPP_ADJ, ground height", "",
         f"Grid of {SEAM_STEP_DEG:g} deg over +/-{SEAM_HALF_DEG:g} deg around each point, nearest cell in each product.", "",
         "| Around | Points | Median (m) | Median abs (m) | 90th pct abs (m) |", "|---|---|---|---|---|"]
    for r in seam_rows:
        L.append(f"| {r['at'][0]:g}, {r['at'][1]:g} E | {r['n']} | {r['median']:+.1f} | {r['median_abs']:.1f} | {r['p90_abs']:.1f} |")
    L += ["", "A median near zero means the two products share georeferencing, units (after km to m) and height reference; the spread is "
          "the difference between a 59 m merged LOLA+Kaguya product and a 60 m LOLA-only interpolation, read at nearest cells.", "",
          "## 2. Polar sites: 60 m patch against the 20 m DEM", "",
          "| Site | Complete rays 20 m | Complete rays 60 m | Ground 20 m (m) | Ground 60 m (m) | Rays compared | Median abs (deg) | Max abs (deg) | Highest horizon 60 m (deg) |",
          "|---|---|---|---|---|---|---|---|---|"]
    for sid, r in polar.items():
        L.append(f"| `{sid}` | {r['valid20']}/720 | {r['valid60']}/720 | {r['ground20']:.1f} | {r['ground60']:.1f} | {r['n_both']} | {r['median_abs']:.3f} | {r['max_abs']:.3f} | {r['max60']:.2f} |")
    p69_ids = tuple(s["id"] for s in sites if s["tier"] == "terrain_20m" and s["category"] == "artemis_region" and s["id"] not in
                    ("shackleton_rim", "peak_near_shackleton", "malapert_massif") and p69.sample_product69(p69.read_raster(p69.PRODUCT69_SUN_TIF), s["lat_deg"], s["lon_deg_east"]).in_bounds)
    p69_rows = p69.run_comparison(p69_ids) if p69_ids and p69.PRODUCT69_SUN_TIF.exists() else {}
    L += ["", "## 3. New 20 m Artemis III sites against NASA PGDA product 69 (independent)", "",
          "Product 69 (Mazarico et al. 2011) gives average Sun and Earth visibility from LOLA terrain; ours is 2024-2040 hourly from the "
          "committed ephemeris and the medium horizon file, as in `pipeline/validation/product69_table.md` for the four original sites. "
          "The periods differ (product 69 averages its own span), so close agreement, not equality, is expected.", "",
          "As for the original sites (Peak near Shackleton's Sun differs by +29.6 points there), a point on a rim sits where product 69's 60 m pixels change "
          "steeply, so the 3x3 neighbourhood range is shown with each pixel value.", "",
          "| Site | Sun, product 69 pixel (3x3 range) | Sun, ours centre (cautious to optimistic) | Earth, product 69 pixel (3x3 range) | Earth, ours centre (cautious to optimistic) |",
          "|---|---|---|---|---|"]
    for sid, r in p69_rows.items():
        cs, ce, ps, pe = r["cey_sun"], r["cey_earth"], r["p69_sun"], r["p69_earth"]
        L.append(f"| `{sid}` | {ps.value:.1%} ({ps.neighborhood_min:.1%}-{ps.neighborhood_max:.1%}) | {cs.centre:.1%} ({cs.cautious:.1%}-{cs.optimistic:.1%}) | "
                 f"{pe.value:.1%} ({pe.neighborhood_min:.1%}-{pe.neighborhood_max:.1%}) | {ce.centre:.1%} ({ce.cautious:.1%}-{ce.optimistic:.1%}) |")
    if not p69_rows:
        L.append("| (product 69 rasters not present, or no new site inside its 85 S square) | | | | | |")
    L += ["", "## 4. Every T5.11 horizon file (medium class, 2 m)", "", "| Site | Tier | DEM product | Resolution (m) | Valid | Lowest (deg) | Highest (deg) |", "|---|---|---|---|---|---|---|"]
    for s in sites:
        if s["tier"] not in ("terrain_20m", "terrain_60m") or s["id"] in ("shackleton_rim", "peak_near_shackleton", "malapert_massif", "im2_mons_mouton"):
            continue
        doc = json.loads((ROOT / "data" / s["horizon_files"]["medium"]).read_text(encoding="utf-8"))
        el = np.array(doc["elevation_deg"])
        L.append(f"| `{s['id']}` | {s['tier']} | {doc['dem']['product']} | {doc['dem']['resolution_m']:.1f} | {sum(doc['valid'])}/720 | {el.min():.2f} | {el.max():.2f} |")
    L += ["", "## Limits", "",
          "- SLDEM2015 patches use 59 m data within 30 km of the site and 118 m data beyond (`pipeline/horizon/patches.py`).",
          "- The 60 m margin (0.4 deg) is a starting guess between the 20 m and 80 m guesses, not tuned (CONTRACTS section 1).",
          "- New site coordinates come from the IAU Moon 2000 system of their source files and are taken as MOON_ME without conversion (unverified).", ""]
    REPORT.write_text("\n".join(L), encoding="utf-8", newline="\n")
    print(REPORT.relative_to(ROOT))
    print(json.dumps({"seam": seam_rows, "polar": polar}, default=float, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main())
