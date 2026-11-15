"""Compare CeyNova hourly Moon-surface visibility (2024-2040) against PGDA Product 69.

PGDA Product 69 (Mazarico et al., LOLA AVGVISIB 85S 60 m):
    - Data span: 2009-07-13 to 2013-07-18 (Sun and Earth files).
    - Grid: 5058 x 5058 int16 south-polar stereographic, R = 1,737,400.0 m,
      tiepoint (-151,740.0, 151,740.0) m, pixel scale 60.0 m.
    - Pixel values: nodata = -32768; valid fraction = raw_int16 * 4e-5 (0..1).

CeyNova evaluation:
    - Reads bundled binary ephemeris data/ephemeris/2024.bin..2040.bin
      (17 calendar years sampled at UTC whole hours) and bundled 20 m terrain
      horizon profiles data/horizon/<site>_medium.json (observer height 2.0 m).
    - Reports nearest-pixel and 3x3-neighborhood Product 69 values alongside
      CeyNova centre, upper-limb, cautious (+margin), and optimistic (-margin)
      fractions without tuning either dataset.

Usage (from repository root):
    python -m pipeline.validation.product69_compare
"""
from __future__ import annotations

import json
import math
import pathlib
from dataclasses import dataclass

import numpy as np
import rasterio

from pipeline.ephemeris.format import unpack
from pipeline.geometry import SUN_RADIUS_KM, site_frame, site_position_km
from pipeline.horizon.profile import read_profile

ROOT = pathlib.Path(__file__).resolve().parent.parent.parent
DATA_DIR = ROOT / "data"
EPH_DIR = DATA_DIR / "ephemeris"
HORIZON_DIR = DATA_DIR / "horizon"
VAL_DIR = DATA_DIR / "validation"
DEFAULT_REPORT_PATH = pathlib.Path(__file__).resolve().parent / "product69_table.md"

PRODUCT69_SUN_TIF = VAL_DIR / "AVGVISIB_85S_060M_201608.TIF"
PRODUCT69_EARTH_TIF = VAL_DIR / "AVGVISIB_85S_060M_201608_EARTH.TIF"

# GeoTIFF tags verified on AVGVISIB_85S_060M_201608*.TIF (read with tifffile when first inspected):
STEREO_RADIUS_M = 1_737_400.0
TIEPOINT_X_M = -151_740.0
TIEPOINT_Y_M = 151_740.0
PIXEL_SCALE_M = 60.0
NODATA_I16 = -32768
PRODUCT69_SCALE = 4e-5

# Browser contracts use Earth mean radius 6371 km (docs/CONTRACTS.md §1, web/src/core/geometry.ts).
EARTH_DISK_RADIUS_KM = 6371.0
MARGIN_20M_DEG = 0.25

SOUTH_POLAR_SITE_IDS = (
    "shackleton_rim",
    "peak_near_shackleton",
    "malapert_massif",
    "im2_mons_mouton",
)


@dataclass(frozen=True)
class Product69Sample:
    in_bounds: bool
    x_m: float
    y_m: float
    row: int | None
    col: int | None
    value: float | None
    neighborhood_min: float | None
    neighborhood_max: float | None


@dataclass(frozen=True)
class VisibilityFractions:
    n_hours: int
    n_valid_hours: int
    centre: float
    upper_limb: float
    cautious: float
    optimistic: float


def project_south_polar_stereographic(lat_deg: float, lon_deg_east: float) -> tuple[float, float]:
    """Return (x_m, y_m) in south-polar stereographic projection (R = 1,737,400 m)."""
    r = 2.0 * STEREO_RADIUS_M * math.tan(math.radians(90.0 + lat_deg) / 2.0)
    lon = math.radians(lon_deg_east)
    return r * math.sin(lon), r * math.cos(lon)


def latlon_to_pixel(lat_deg: float, lon_deg_east: float, shape: tuple[int, int]) -> tuple[float, float, int | None, int | None]:
    """Project (lat, lon) onto the Product 69 grid, returning (x_m, y_m, row, col)."""
    x_m, y_m = project_south_polar_stereographic(lat_deg, lon_deg_east)
    col = int(math.floor((x_m - TIEPOINT_X_M) / PIXEL_SCALE_M))
    row = int(math.floor((TIEPOINT_Y_M - y_m) / PIXEL_SCALE_M))
    nrows, ncols = shape
    if 0 <= row < nrows and 0 <= col < ncols:
        return x_m, y_m, row, col
    return x_m, y_m, None, None


def sample_product69(raster: np.ndarray, lat_deg: float, lon_deg_east: float) -> Product69Sample:
    """Read pixel fraction (and 3x3 neighborhood range) from a Product 69 int16 raster."""
    x_m, y_m, row, col = latlon_to_pixel(lat_deg, lon_deg_east, raster.shape)
    if row is None or col is None:
        return Product69Sample(False, x_m, y_m, None, None, None, None, None)

    raw = int(raster[row, col])
    val = None if raw == NODATA_I16 else float(raw * PRODUCT69_SCALE)

    r0 = max(0, row - 1)
    r1 = min(raster.shape[0], row + 2)
    c0 = max(0, col - 1)
    c1 = min(raster.shape[1], col + 2)
    patch = raster[r0:r1, c0:c1]
    valid_patch = patch[patch != NODATA_I16]
    if valid_patch.size == 0:
        n_min = None
        n_max = None
    else:
        n_min = float(valid_patch.min() * PRODUCT69_SCALE)
        n_max = float(valid_patch.max() * PRODUCT69_SCALE)

    return Product69Sample(True, x_m, y_m, row, col, val, n_min, n_max)


def load_hourly_ephemeris(years: range | tuple[int, ...] = range(2024, 2041), eph_dir: pathlib.Path = EPH_DIR) -> np.ndarray:
    """Load exact UTC whole-hour ephemeris samples [N, 7] across the requested years."""
    chunks: list[np.ndarray] = []
    for year in years:
        path = eph_dir / f"{year}.bin"
        if not path.is_file():
            raise FileNotFoundError(f"Missing ephemeris file: {path}")
        header, samples = unpack(path.read_bytes())
        if header["step_s"] != 1800:
            raise ValueError(f"Expected step_s=1800 in {path.name}, got {header['step_s']}")
        # Layout has PAD=2 half-hour samples before Jan 1 00:00Z and 2 after next Jan 1 00:00Z.
        # Slicing [2:-3:2] selects [Jan 1 00:00Z .. Dec 31 23:00Z] at 3600 s cadence.
        hourly = samples[2:-3:2]
        chunks.append(hourly)
    return np.concatenate(chunks, axis=0)


def compute_body_visibility_fractions(
    hourly_samples: np.ndarray,
    profile: dict,
    body: str,
    margin_deg: float = MARGIN_20M_DEG,
) -> VisibilityFractions:
    """Vectorized Sun/Earth visibility fractions using CeyNova geometry and horizon contracts."""
    if body == "sun":
        r_body = hourly_samples[:, 0:3].astype(np.float64) * hourly_samples[:, 3:4].astype(np.float64)
        body_radius_km = SUN_RADIUS_KM
    elif body == "earth":
        r_body = hourly_samples[:, 4:7].astype(np.float64)
        body_radius_km = EARTH_DISK_RADIUS_KM
    else:
        raise ValueError(f"Unknown body: {body}")

    lat_deg = float(profile["lat_deg"])
    lon_deg = float(profile["lon_deg_east"])
    total_height_m = float(profile["ground_elevation_m"]) + float(profile["observer_height_m"])

    frame = site_frame(lat_deg, lon_deg)
    r_site = site_position_km(lat_deg, lon_deg, total_height_m)
    vec = r_body - r_site
    dist = np.linalg.norm(vec, axis=1)

    x_e = vec @ frame["east"]
    x_n = vec @ frame["north"]
    x_u = vec @ frame["up"]

    az_deg = np.degrees(np.arctan2(x_e, x_n)) % 360.0
    el_deg = np.degrees(np.arcsin(np.clip(x_u / dist, -1.0, 1.0)))
    angrad_deg = np.degrees(np.arcsin(np.clip(body_radius_km / dist, -1.0, 1.0)))

    az_step = float(profile["az_step_deg"])
    n = int(profile["n"])
    elev_arr = np.asarray(profile["elevation_deg"], dtype=np.float64)
    valid_arr = np.asarray(profile["valid"], dtype=np.uint8)

    pos = ((az_deg % 360.0) / az_step) % n
    i0 = np.floor(pos).astype(np.int64)
    i1 = (i0 + 1) % n
    frac = pos - i0
    ok = (valid_arr[i0] != 0) & (valid_arr[i1] != 0)
    h_el = elev_arr[i0] + frac * (elev_arr[i1] - elev_arr[i0])

    n_valid = int(np.count_nonzero(ok))
    if n_valid == 0:
        raise ValueError(f"No valid horizon samples intersected for {profile['site_id']}")

    centre = float(np.count_nonzero(ok & (el_deg > h_el)) / n_valid)
    upper_limb = float(np.count_nonzero(ok & ((el_deg + angrad_deg) > h_el)) / n_valid)
    cautious = float(np.count_nonzero(ok & (el_deg > (h_el + margin_deg))) / n_valid)
    optimistic = float(np.count_nonzero(ok & ((el_deg + angrad_deg) > (h_el - margin_deg))) / n_valid)

    return VisibilityFractions(
        n_hours=int(len(hourly_samples)),
        n_valid_hours=n_valid,
        centre=centre,
        upper_limb=upper_limb,
        cautious=cautious,
        optimistic=optimistic,
    )


def _fmt_pct(val: float | None) -> str:
    return "outside 85°S grid" if val is None else f"{val * 100.0:.2f}%"


def read_raster(path: pathlib.Path) -> np.ndarray:
    """Band 1 of a Product 69 GeoTIFF as stored (raw int16, no scaling or masking applied)."""
    with rasterio.open(path) as ds:
        return ds.read(1)


def run_comparison(site_ids: tuple[str, ...] = SOUTH_POLAR_SITE_IDS) -> dict[str, dict]:
    """Compare 20 m terrain sites (default: the 4 curated south-polar sites) against Product 69 Sun & Earth rasters."""
    sites_doc = json.loads((DATA_DIR / "sites.json").read_text(encoding="utf-8"))
    sites_by_id = {s["id"]: s for s in sites_doc}

    sun_raster = read_raster(PRODUCT69_SUN_TIF)
    earth_raster = read_raster(PRODUCT69_EARTH_TIF)
    hourly = load_hourly_ephemeris(range(2024, 2041))

    results: dict[str, dict] = {}
    for site_id in site_ids:
        site = sites_by_id[site_id]
        lat_deg = float(site["lat_deg"])
        lon_deg = float(site["lon_deg_east"])
        profile = read_profile(HORIZON_DIR / f"{site_id}_medium.json")

        p69_sun = sample_product69(sun_raster, lat_deg, lon_deg)
        p69_earth = sample_product69(earth_raster, lat_deg, lon_deg)
        cey_sun = compute_body_visibility_fractions(hourly, profile, "sun", MARGIN_20M_DEG)
        cey_earth = compute_body_visibility_fractions(hourly, profile, "earth", MARGIN_20M_DEG)

        results[site_id] = {
            "site": site,
            "profile": profile,
            "p69_sun": p69_sun,
            "p69_earth": p69_earth,
            "cey_sun": cey_sun,
            "cey_earth": cey_earth,
        }
    return results


def format_markdown(results: dict[str, dict]) -> str:
    """Format the Product 69 comparison as a markdown report."""
    first = next(iter(results.values()))
    n_hours = first["cey_sun"].n_hours
    lines = [
        "# PGDA Product 69 vs CeyNova Comparison (2024–2040 Hourly)",
        "",
        f"- **Product 69 source:** `AVGVISIB_85S_060M_201608.TIF` (Sun) and `AVGVISIB_85S_060M_201608_EARTH.TIF` (Earth), 60 m resolution, 2009-07-13 to 2013-07-18 span.",
        f"- **CeyNova evaluation:** `data/ephemeris/2024.bin..2040.bin` ({n_hours:,} UTC hours = 17 calendar years) against `data/horizon/*_medium.json` (20 m LOLA DEM, 2.0 m observer height, 0.25° margin).",
        "",
        "| Site | Body | P69 Pixel | P69 3×3 Min–Max | CeyNova Centre | CeyNova Upper Limb | CeyNova Cautious (+0.25°) | CeyNova Optimistic (−0.25°) | Diff (Centre − P69) |",
        "|---|---|---|---|---|---|---|---|---|",
    ]

    for site_id, row in results.items():
        site = row["site"]
        for body_key, body_label, p69_key, cey_key in (
            ("sun", "Sun", "p69_sun", "cey_sun"),
            ("earth", "Earth", "p69_earth", "cey_earth"),
        ):
            p69: Product69Sample = row[p69_key]
            cey: VisibilityFractions = row[cey_key]
            if not p69.in_bounds or p69.value is None:
                p69_str = f"outside ({p69.x_m/1000:.1f}, {p69.y_m/1000:.1f}) km"
                patch_str = "—"
                diff_str = "—"
            else:
                p69_str = f"{p69.value * 100:.2f}% (r={p69.row}, c={p69.col})"
                patch_str = f"{p69.neighborhood_min * 100:.2f}%–{p69.neighborhood_max * 100:.2f}%"
                diff_pp = (cey.centre - p69.value) * 100.0
                diff_str = f"{diff_pp:+.2f} pp"
            lines.append(
                f"| `{site_id}` ({site['lat_deg']:.3f}°, {site['lon_deg_east']:.3f}°) "
                f"| {body_label} | {p69_str} | {patch_str} "
                f"| {_fmt_pct(cey.centre)} | {_fmt_pct(cey.upper_limb)} "
                f"| {_fmt_pct(cey.cautious)} | {_fmt_pct(cey.optimistic)} | {diff_str} |"
            )

    lines.append("")
    return "\n".join(lines)


def main() -> int:
    results = run_comparison()
    md = format_markdown(results)
    DEFAULT_REPORT_PATH.write_text(md, encoding="utf-8", newline="\n")
    print(f"Wrote {DEFAULT_REPORT_PATH} ({len(results)} sites)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
