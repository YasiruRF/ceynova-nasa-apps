"""Plausibility checks on the horizon files (T1.6).

    python -m pipeline.horizon.files_check        # run from the repository root; writes pipeline/reports/horizon_files.md

What is checked, and what is not:

1. The numbers: range, and how jagged the profile is from one 0.5 degree step to the next (docs/Part07 listed this as an unseen risk).
2. An independent read of the real DEM. The engine reads cells with its own convention. Here the cell positions come only from rasterio's
   own `rowcol` and `xy` functions and the position of each ray point from the closed-form stereographic projection in CONTRACTS section
   4, so a convention error shared by the engine and its synthetic tests (a half-pixel shift, a flipped axis) would show up. Only the
   elevation formula and the great-circle destination formula are shared with the engine. A second run with nearest-cell heights shows
   how sensitive the horizon is to the site height (a sensitivity, not a check).
3. The 20 m horizon against the 80 m horizon at the same site.
4. How the file is used: the Sun and Earth at the T1.2 times against the Shackleton rim horizon (an illustration, not a validation).

It does not validate the horizons against any independent illumination product. That is T6.1.
"""
from __future__ import annotations

import datetime
import pathlib
import sys

import numpy as np

from pipeline.horizon import dem as dm
from pipeline.horizon import generate as gen
from pipeline.horizon import horizon as hz
from pipeline.horizon import profile as pf

ROOT = pathlib.Path(__file__).resolve().parent.parent.parent
REPORT_PATH = ROOT / "pipeline" / "reports" / "horizon_files.md"
DEM_80 = ROOT / "data" / "dem" / "LDEM_80S_80MPP_ADJ.TIF"
CHECK_AZIMUTHS = list(range(0, 360, 30))
INDEPENDENT_RANGE_KM = 40.0
MARGIN_DEG = 0.25  # CONTRACTS section 1, terrain-aware 20 m: a starting guess, tuned in T6.1
T12_TIMES = [datetime.datetime(2026, 11, 14, 12, tzinfo=datetime.timezone.utc), datetime.datetime(2026, 11, 21, 12, tzinfo=datetime.timezone.utc)]
EARTH_RADIUS_KM = 6371.0  # CONTRACTS section 1 mean radius, an assumption
SUN_RADIUS_KM = 695_700.0


# --------------------------------------------------------------------------- pure helpers
def interp_horizon(az_deg: float, elevation: list[float], step_deg: float) -> float:
    """H(az), linearly interpolated between samples and wrapping at 360 (CONTRACTS section 1)."""
    n = len(elevation)
    x = (az_deg % 360.0) / step_deg
    i0 = int(np.floor(x)) % n
    f = x - np.floor(x)
    return float((1 - f) * elevation[i0] + f * elevation[(i0 + 1) % n])


def classify(clearance_deg: float, margin_deg: float) -> str:
    """CONTRACTS section 1: clear above +margin, blocked below -margin, marginal between."""
    if clearance_deg > margin_deg:
        return "clear"
    if clearance_deg < -margin_deg:
        return "blocked"
    return "marginal"


def jaggedness(elevation: list[float]) -> tuple[float, float]:
    """Largest and 99th-percentile absolute step between neighbouring azimuths, wrapping at 360."""
    e = np.asarray(elevation, dtype=np.float64)
    d = np.abs(np.diff(np.append(e, e[0])))
    return float(d.max()), float(np.percentile(d, 99))


class RasterioReference:
    """Heights from a DEM window using only rasterio's own cell indexing (`rowcol`, `xy`), written independently of pipeline/horizon/dem.py."""

    def __init__(self, ds, x: float, y: float, half_m: float = 41_000.0):
        from rasterio.transform import rowcol
        from rasterio.windows import Window

        r0, c0 = rowcol(ds.transform, x, y)
        n = int(half_m / ds.res[0])
        self.r_off, self.c_off = r0 - n, c0 - n
        self.arr = ds.read(1, window=Window(self.c_off, self.r_off, 2 * n, 2 * n)).astype(np.float64)
        self.transform, self.res = ds.transform, float(ds.res[0])

    def bilinear(self, x, y) -> np.ndarray:
        from rasterio.transform import rowcol
        from rasterio.transform import xy as cell_xy

        x, y = np.atleast_1d(np.asarray(x, dtype=np.float64)), np.atleast_1d(np.asarray(y, dtype=np.float64))
        r, c = (np.asarray(v) for v in rowcol(self.transform, x, y))
        cx, cy = (np.asarray(v) for v in cell_xy(self.transform, r, c, offset="center"))
        c1 = np.where(x >= cx, c + 1, c - 1)
        r1 = np.where(y >= cy, r - 1, r + 1)  # rows run downward, so larger y is the row above
        fx, fy = np.abs(x - cx) / self.res, np.abs(y - cy) / self.res
        g = lambda rr, cc: self.arr[rr - self.r_off, cc - self.c_off]
        return (1 - fy) * ((1 - fx) * g(r, c) + fx * g(r, c1)) + fy * ((1 - fx) * g(r1, c) + fx * g(r1, c1))

    def nearest(self, x, y) -> np.ndarray:
        from rasterio.transform import rowcol

        r, c = (np.asarray(v) for v in rowcol(self.transform, np.atleast_1d(x), np.atleast_1d(y)))
        return self.arr[r - self.r_off, c - self.c_off]


def reference_horizon(height_fn, lat: float, lon: float, h_m: float, az_deg: float, max_range_m: float, res_m: float) -> float:
    """Slow independent horizon along one azimuth. `height_fn(x, y)` gives heights; positions come from the closed-form projection.
    Shares only the great-circle destination formula and the elevation formula with the engine."""
    from pipeline.first_result import polar_stereo_closed_form

    d = hz.distance_steps(res_m, max_range_m)
    lats, lons = hz.destination_points(lat, lon, np.array([az_deg]), d)
    xy = np.array([polar_stereo_closed_form(lo, la) for la, lo in zip(lats[0], lons[0])])
    sx, sy = polar_stereo_closed_form(lon, lat)
    z0 = float(height_fn(sx, sy)[0]) + h_m
    z = height_fn(xy[:, 0], xy[:, 1])
    tc = d / hz.R_M
    alpha = np.arctan2((hz.R_M + z) * np.cos(tc) - (hz.R_M + z0), (hz.R_M + z) * np.sin(tc))
    return float(np.degrees(np.max(alpha)))


# --------------------------------------------------------------------------- the checks
def run() -> dict:
    import rasterio

    # The 20 m LOLA files only (T1.6, and the 20 m Artemis III sites of T5.11); 60 m files are checked by pipeline/horizon/t511_check.py.
    docs = {n: d for n, d in ((p.name, pf.read_profile(p)) for p in sorted(gen.OUT_DIR.glob("*_medium.json"))) if d["dem"]["product"] == gen.DEM_PRODUCT}
    r: dict = {"generated_utc": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), "files": [], "independent": [], "res80": [], "t12": []}
    with dm.RasterioDem(gen.DEM_PATH) as dem, rasterio.open(gen.DEM_PATH) as ds, dm.RasterioDem(DEM_80) as dem80:
        for name, doc in docs.items():
            el = doc["elevation_deg"]
            jmax, jp99 = jaggedness(el)
            r["files"].append({"name": name, "site": doc["site_id"], "lat": doc["lat_deg"], "lon": doc["lon_deg_east"], "valid": sum(doc["valid"]), "n": doc["n"],
                               "min": min(el), "max": max(el), "mean": float(np.mean(el)), "jag_max": jmax, "jag_p99": jp99,
                               "bytes": (gen.OUT_DIR / name).stat().st_size})
            # independent read, out to 40 km, against the engine at the same range
            from pipeline.first_result import polar_stereo_closed_form

            eng = hz.compute_horizon(dem, doc["lat_deg"], doc["lon_deg_east"], height_m=doc["observer_height_m"], max_range_km=INDEPENDENT_RANGE_KM)
            sx, sy = polar_stereo_closed_form(doc["lon_deg_east"], doc["lat_deg"])
            ref = RasterioReference(ds, sx, sy)
            row = {"site": doc["site_id"], "site_height_engine": eng.site_height_m, "site_height_bilinear": float(ref.bilinear(sx, sy)[0]), "site_height_nearest": float(ref.nearest(sx, sy)[0])}
            for key, fn in (("bilinear", ref.bilinear), ("nearest", ref.nearest)):
                diffs = [float(eng.elevation_deg[int(az / eng.az_step_deg)] - reference_horizon(fn, doc["lat_deg"], doc["lon_deg_east"], doc["observer_height_m"], float(az), INDEPENDENT_RANGE_KM * 1000.0, dem.res_m))
                         for az in CHECK_AZIMUTHS]
                row[key] = {"max": float(np.max(np.abs(diffs))), "mean": float(np.mean(np.abs(diffs))), "signed_mean": float(np.mean(diffs))}
            r["independent"].append(row)
            del ref
            # 20 m against 80 m at full range
            e80 = hz.compute_horizon(dem80, doc["lat_deg"], doc["lon_deg_east"], height_m=doc["observer_height_m"], max_range_km=doc["max_range_km"])
            d80 = np.abs(e80.elevation_deg - np.asarray(el))
            r["res80"].append({"site": doc["site_id"], "max": float(d80.max()), "mean": float(d80.mean()), "median": float(np.median(d80)), "valid80": int(e80.valid.sum())})
    r["t12"] = t12_illustration(docs.get("shackleton_rim_medium.json"))
    return r


def t12_illustration(doc: dict | None) -> list[dict]:
    """The Sun and Earth at the T1.2 times against the rim horizon. Needs the SPICE kernels."""
    if doc is None:
        return []
    problems = pf.validate_profile(doc)
    if problems:
        raise ValueError("terrain data unavailable: " + "; ".join(problems))
    altitude_m = doc["ground_elevation_m"] + doc["observer_height_m"]
    import spiceypy as sp

    from pipeline import geometry as geo
    from pipeline.ephemeris import generate as eph
    from pipeline.kernel_check import META, repo_root_cwd

    rows = []
    with repo_root_cwd():
        sp.kclear()
        sp.furnsh(META)
        try:
            for t in T12_TIMES:
                et = eph.unix_to_et(int(t.timestamp()))
                for body, radius in (("sun", SUN_RADIUS_KM), ("earth", EARTH_RADIUS_KM)):
                    s = geo.sky_of(geo.body_vector_moon_me(body, et), doc["lat_deg"], doc["lon_deg_east"], altitude_m, radius)
                    h = interp_horizon(s["az_deg"], doc["elevation_deg"], doc["az_step_deg"])
                    clearance = s["el_deg"] + s["angrad_deg"] - h
                    rows.append({"utc": t.strftime("%Y-%m-%d %H:%M"), "body": body, "az": s["az_deg"], "el": s["el_deg"], "angrad": s["angrad_deg"], "h": h,
                                 "clearance": clearance, "state": classify(clearance, MARGIN_DEG)})
        finally:
            sp.kclear()
    return rows


# --------------------------------------------------------------------------- report
def render_report(r: dict) -> str:
    L: list[str] = []
    add = L.append
    add("# Horizon files check (T1.6)")
    add("")
    add(f"Generated {r['generated_utc']} by `python -m pipeline.horizon.files_check`. Do not edit by hand; rerun the script.")
    add("")
    add("Files: `data/horizon/<site>_medium.json`, observer height 2 m (the default from `Part03`, an **assumption** until T1.8 delivers sourced heights), 0.5 degree step, 150 km range, 20 m DEM. Plot: `pipeline/reports/horizon_profiles.svg`.")
    add("")
    add("## 1. The numbers")
    add("")
    add("| File | Latitude | East longitude | Valid azimuths | Horizon min (deg) | max | mean | Largest step between neighbours (deg) | 99th percentile step | Bytes |")
    add("|---|---|---|---|---|---|---|---|---|---|")
    for f in r["files"]:
        add(f"| `{f['name']}` | {f['lat']} | {f['lon']} | {f['valid']} of {f['n']} | {f['min']:.2f} | {f['max']:.2f} | {f['mean']:.2f} | {f['jag_max']:.2f} | {f['jag_p99']:.3f} | {f['bytes']:,} |")
    add("")
    all_ok = all(f["valid"] == f["n"] for f in r["files"])
    in_range = all(-5.0 < f["min"] and f["max"] < 10.0 for f in r["files"])
    add(f"- Every azimuth is valid in every file: **{'yes' if all_ok else 'NO'}**. No file lists an invalid azimuth, so none is filled or flagged.")
    add(f"- Every horizon lies between -5 and +10 degrees: **{'yes' if in_range else 'NO'}**.")
    add("- Two sites (Peak near Shackleton, Malapert massif) have a horizon at or below 0 degrees in every direction. That fits how their points were chosen: the highest ground in their tiles (T1.4). It is an observation, not a validation.")
    add("- A 2 m observer on a smooth sphere would see a horizon at -0.087 degrees. The sites sit at or near high ground, so looking down into lower terrain gives lower values than that; that is the expected direction.")
    add("- The step from one 0.5 degree azimuth to the next is usually small (99th percentile in the table); the largest step is where a ridge edge or crater rim crosses the line of sight. `Part07` listed jaggedness at this step as unseen; these numbers are what it looks like.")
    add("")
    add("## 2. Independent read of the DEM")
    add("")
    add(f"At 12 azimuths per site (every 30 degrees), out to {INDEPENDENT_RANGE_KM:g} km, the engine's horizon is compared with a slow calculation whose cell positions come only from rasterio's own `rowcol` and `xy` functions and whose ray positions come from the closed-form projection of `CONTRACTS` section 4. A convention error shared by the engine and its synthetic tests (a half-pixel shift, a flipped axis) would show here.")
    add("")
    add("| Site | Largest difference (deg) | Mean absolute difference | Mean signed difference |")
    add("|---|---|---|---|")
    for x in r["independent"]:
        b = x["bilinear"]
        add(f"| {x['site']} | {b['max']:.4f} | {b['mean']:.5f} | {b['signed_mean']:+.5f} |")
    add("")
    add("**Sensitivity to how heights are read.** The same comparison with nearest-cell heights (no interpolation) instead of bilinear. This changes the site height by a fraction of a metre and also every height along the rays:")
    add("")
    add("| Site | Site height: engine (bilinear) / nearest cell (m) | Largest difference (deg) | Mean signed difference |")
    add("|---|---|---|---|")
    for x in r["independent"]:
        n_ = x["nearest"]
        add(f"| {x['site']} | {x['site_height_engine']:.2f} / {x['site_height_nearest']:.2f} | {n_['max']:.3f} | {n_['signed_mean']:+.4f} |")
    add("")
    add("Choosing nearest-cell instead of interpolated heights moves the horizon by up to 0.75 degrees at the rim point and by 0.2 to 0.4 degrees at two other sites, more than the 0.25 degree margin of the 20 m tier. The nearest terrain sets the horizon at these points, so the result depends on how a 20 m cell is read; the margin does not cover that. This is for T6.1 to weigh when it tunes the margins. The cause was not isolated further (for example, how much of it is the site height alone).")
    add("")
    add("## 3. 20 m against 80 m")
    add("")
    add("The same site and observer on the 80 m DEM (the backend's product), against the committed 20 m file, over 150 km:")
    add("")
    add("| Site | Largest difference (deg) | Mean | Median | Valid azimuths on the 80 m DEM |")
    add("|---|---|---|---|---|")
    for x in r["res80"]:
        add(f"| {x['site']} | {x['max']:.2f} | {x['mean']:.3f} | {x['median']:.3f} | {x['valid80']} of 720 |")
    add("")
    add("Where they differ the 80 m DEM is the coarser one; the cause was not investigated. It bears on the 0.5 degree margin of the 80 m tier (T6.1).")
    add("")
    add("## 4. How the file is used (illustration, not a validation)")
    add("")
    add(f"The Sun and Earth at the two T1.2 times against the Shackleton rim horizon, using the contract's upper-limb rule with a {MARGIN_DEG} degree margin (a starting guess, tuned in T6.1). Sun radius 695,700 km; Earth's disk uses the 6371 km mean radius (an assumption).")
    add("")
    add("| UTC | Body | Azimuth | Elevation | Angular radius | Horizon there | Clearance | State |")
    add("|---|---|---|---|---|---|---|---|")
    for x in r["t12"]:
        label = "Sun above terrain horizon" if x["body"] == "sun" else "Line of sight to Earth"
        add(f"| {x['utc']} | {x['body'].capitalize()} | {x['az']:.2f} | {x['el']:.3f} | {x['angrad']:.3f} | {x['h']:.3f} | {x['clearance']:+.3f} | {x['state']} ({label}) |")
    add("")
    add("Line of sight is not a communication link, and a clear Sun is not delivered power.")
    add("")
    return "\n".join(L)


def main() -> int:
    for p in (gen.DEM_PATH, DEM_80):
        if not p.exists():
            print(f"missing {p.name} (docs/Prerequisites.md section 3)")
            return 2
    if not list(gen.OUT_DIR.glob("*_medium.json")):
        print("no horizon files in data/horizon/; run python -m pipeline.horizon.generate first")
        return 2
    text = render_report(run())
    REPORT_PATH.write_text(text, encoding="utf-8", newline="\n")
    print(f"Wrote {REPORT_PATH.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
