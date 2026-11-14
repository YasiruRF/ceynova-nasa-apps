"""Generate the horizon files data/horizon/<site>_<class>.json for the terrain-aware sites (T1.6).

    python -m pipeline.horizon.generate --classes medium        # run from the repository root

For every site in data/sites.json with tier `terrain_20m` the 20 m LOLA DEM is read window by window and the horizon is computed
by pipeline/horizon/horizon.py (docs/CONTRACTS.md section 4). Nothing is edited by hand; every file carries its DEM product and
resolution, the DEM retrieval date, the parameters and the generation time.
Horizon format 2 also preserves the ground elevation sampled by that same ray
march. Regeneration is the migration path for legacy profiles; do not copy a
height from a different DEM or a catalogue note into an old file.

Observer height. Only the `medium` class has a height so far: the default 2 m from docs/Part03_Fidelity_and_Horizon.md, an
**assumption** (it is not known to be representative of a real lander). `small` and `large` need real specifications from
T1.8 and are refused until then.
"""
from __future__ import annotations

import argparse
import json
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
CLASS_HEIGHT_M = {"medium": 2.0}  # assumption until T1.8 delivers sourced heights for small and large
MAX_RANGE_KM = 150.0
AZ_STEP_DEG = 0.5


def dem_retrieved_date(readme: pathlib.Path = DEM_README) -> str:
    """The retrieval date recorded in data/README.md by T0.2, as written there (a date, no time of day)."""
    m = re.search(r"Retrieved:\s*(\d{4}-\d{2}-\d{2})", readme.read_text(encoding="utf-8"))
    if not m:
        raise ValueError("data/README.md has no 'Retrieved: YYYY-MM-DD' line")
    return m.group(1)


def terrain_sites(sites_path: pathlib.Path = SITES_PATH) -> list[dict]:
    sites = json.loads(sites_path.read_text(encoding="utf-8"))
    return [s for s in sites if s["tier"] == "terrain_20m"]


def generate(classes: list[str], site_ids: list[str] | None = None, out_dir: pathlib.Path = OUT_DIR, sites_path: pathlib.Path = SITES_PATH,
             dem_path: pathlib.Path = DEM_PATH) -> list[pathlib.Path]:
    for c in classes:
        if c not in CLASS_HEIGHT_M:
            raise ValueError(f"no sourced observer height for the {c!r} class yet (needs T1.8); only {sorted(CLASS_HEIGHT_M)} can be generated")
    if not dem_path.exists() or dem_path.stat().st_size != DEM_BYTES:
        raise FileNotFoundError(f"{dem_path} is missing or is not {DEM_BYTES:,} bytes (docs/Prerequisites.md section 3)")
    sites = terrain_sites(sites_path)
    if site_ids:
        unknown = set(site_ids) - {s["id"] for s in sites}
        if unknown:
            raise ValueError(f"not terrain-aware sites in sites.json: {sorted(unknown)}")
        sites = [s for s in sites if s["id"] in site_ids]
    retrieved = dem_retrieved_date()
    written: list[pathlib.Path] = []
    with dm.RasterioDem(dem_path) as dem:
        for s in sites:
            for cls in classes:
                result = hz.compute_horizon(dem, s["lat_deg"], s["lon_deg_east"], height_m=CLASS_HEIGHT_M[cls], az_step_deg=AZ_STEP_DEG, max_range_km=MAX_RANGE_KM)
                doc = pf.build_profile(result, s["id"], cls, DEM_PRODUCT, retrieved)
                path = out_dir / f"{s['id']}_{cls}.json"
                pf.write_profile(path, doc)
                written.append(path)
                shown = path.relative_to(ROOT) if path.is_relative_to(ROOT) else path
                print(f"{s['id']} ({cls}, {CLASS_HEIGHT_M[cls]} m): valid {sum(doc['valid'])}/{doc['n']}, horizon {min(doc['elevation_deg']):.2f} to {max(doc['elevation_deg']):.2f} deg -> {shown}")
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
