"""Generate the horizon files data/horizon/<site>_<class>.json for the terrain-aware sites (T1.6).

    python -m pipeline.horizon.generate --classes small,medium,large   # run from the repository root

For every site in data/sites.json with tier `terrain_20m` the 20 m LOLA DEM is read window by window and the horizon is computed
by pipeline/horizon/horizon.py (docs/CONTRACTS.md section 4). Sites with tier `terrain_60m` (T5.11) use their own local patch,
data/dem/patches/<site>.tif, built by pipeline/horizon/patches.py from SLDEM2015 or the LOLA 60 S DEM; the patch's tags name its
source product and build date, which go into the file's provenance. Nothing is edited by hand; every file carries its DEM product and
resolution, the DEM retrieval date, the parameters and the generation time.
Horizon format 2 also preserves the ground elevation sampled by that same ray
march. Regeneration is the migration path for legacy profiles; do not copy a
height from a different DEM or a catalogue note into an old file.

Observer height above local ground per lander class comes from data/lander_classes.json (T1.8): small 1.5 m, medium 2 m,
large 5 m. All three are **example** values (`"example": true`, `source: null`), not sourced lander specifications; the
files say so through that table, and the app labels them as assumptions (T5.8). A class missing from the table is refused.
"""
from __future__ import annotations

import argparse
import json
import math
import pathlib
import re
import sys

from pipeline.horizon import dem as dm
from pipeline.horizon import horizon as hz
from pipeline.horizon import profile as pf

ROOT = pathlib.Path(__file__).resolve().parent.parent.parent
SITES_PATH = ROOT / "data" / "sites.json"
DEM_PATH = ROOT / "data" / "dem" / "LDEM_80S_20MPP_ADJ.TIF"
DEM_README = ROOT / "data" / "README.md"
OUT_DIR = ROOT / "data" / "horizon"
DEM_PRODUCT = "LDEM_80S_20MPP_ADJ"
DEM_BYTES = 2_696_082_051
LANDER_CLASSES_PATH = ROOT / "data" / "lander_classes.json"
MAX_RANGE_KM = 150.0
AZ_STEP_DEG = 0.5


def dem_retrieved_date(readme: pathlib.Path = DEM_README) -> str:
    """The retrieval date recorded in data/README.md by T0.2, as written there (a date, no time of day)."""
    m = re.search(r"Retrieved:\s*(\d{4}-\d{2}-\d{2})", readme.read_text(encoding="utf-8"))
    if not m:
        raise ValueError("data/README.md has no 'Retrieved: YYYY-MM-DD' line")
    return m.group(1)


def class_heights(path: pathlib.Path = LANDER_CLASSES_PATH) -> dict[str, float]:
    """Observer height above local ground (m) per lander class, from data/lander_classes.json (T1.8). Example values, not sourced."""
    doc = json.loads(path.read_text(encoding="utf-8"))
    out: dict[str, float] = {}
    for cid, c in doc["classes"].items():
        h = c.get("height_m")
        if c.get("id") != cid or cid not in pf.LANDER_CLASSES:
            raise ValueError(f"lander_classes.json: bad class entry {cid!r}")
        if isinstance(h, bool) or not isinstance(h, (int, float)) or not math.isfinite(h) or h < 0:
            raise ValueError(f"lander_classes.json: {cid} height_m must be a finite number of at least 0")
        out[cid] = float(h)
    return out


PATCH_DIR = ROOT / "data" / "dem" / "patches"
TERRAIN_TIERS = ("terrain_20m", "terrain_60m")


def terrain_sites(sites_path: pathlib.Path = SITES_PATH) -> list[dict]:
    sites = json.loads(sites_path.read_text(encoding="utf-8"))
    return [s for s in sites if s["tier"] in TERRAIN_TIERS]


def patch_provenance(path: pathlib.Path) -> tuple[str, str]:
    """(product, built date) from a patch's GeoTIFF tags (pipeline/horizon/patches.py)."""
    import rasterio
    with rasterio.open(path) as ds:
        tags = ds.tags()
    if not tags.get("source") or not re.match(r"^\d{4}-\d{2}-\d{2}", tags.get("built_utc", "")):
        raise ValueError(f"{path.name} has no source/built_utc tags; rebuild it with pipeline.horizon.patches")
    return tags["source"], tags["built_utc"][:10]


def generate(classes: list[str], site_ids: list[str] | None = None, out_dir: pathlib.Path = OUT_DIR, sites_path: pathlib.Path = SITES_PATH,
             dem_path: pathlib.Path = DEM_PATH, classes_path: pathlib.Path = LANDER_CLASSES_PATH) -> list[pathlib.Path]:
    heights = class_heights(classes_path)
    for c in classes:
        if c not in heights:
            raise ValueError(f"no observer height for the {c!r} class in {classes_path.name}; known: {sorted(heights)}")
    sites = terrain_sites(sites_path)
    if site_ids:
        unknown = set(site_ids) - {s["id"] for s in sites}
        if unknown:
            raise ValueError(f"not terrain-aware sites in sites.json: {sorted(unknown)}")
        sites = [s for s in sites if s["id"] in site_ids]
    if any(s["tier"] == "terrain_20m" for s in sites) and (not dem_path.exists() or dem_path.stat().st_size != DEM_BYTES):
        raise FileNotFoundError(f"{dem_path} is missing or is not {DEM_BYTES:,} bytes (docs/Prerequisites.md section 3)")
    retrieved = dem_retrieved_date()
    written: list[pathlib.Path] = []
    for s in sites:
        if s["tier"] == "terrain_20m":
            source, product, date = dem_path, DEM_PRODUCT, retrieved
        else:
            source = PATCH_DIR / f"{s['id']}.tif"
            if not source.exists():
                raise FileNotFoundError(f"{source} is missing: run python -m pipeline.horizon.patches --sites {s['id']}")
            product, date = patch_provenance(source)
        with dm.RasterioDem(source) as dem:
            for cls in classes:
                result = hz.compute_horizon(dem, s["lat_deg"], s["lon_deg_east"], height_m=heights[cls], az_step_deg=AZ_STEP_DEG, max_range_km=MAX_RANGE_KM)
                doc = pf.build_profile(result, s["id"], cls, product, date)
                path = out_dir / f"{s['id']}_{cls}.json"
                pf.write_profile(path, doc)
                written.append(path)
                shown = path.relative_to(ROOT) if path.is_relative_to(ROOT) else path
                print(f"{s['id']} ({cls}, {heights[cls]} m): valid {sum(doc['valid'])}/{doc['n']}, horizon {min(doc['elevation_deg']):.2f} to {max(doc['elevation_deg']):.2f} deg -> {shown}")
    return written


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--classes", default="medium", help="comma-separated lander classes (default medium)")
    ap.add_argument("--sites", default="", help="comma-separated site ids (default: every terrain-aware site)")
    ap.add_argument("--out", type=pathlib.Path, default=OUT_DIR)
    a = ap.parse_args(argv)
    generate([c for c in a.classes.split(",") if c], [s for s in a.sites.split(",") if s] or None, a.out)
    return 0


if __name__ == "__main__":
    sys.exit(main())
