"""Build data/sites.json, the ten curated sites (T1.4, docs/CONTRACTS.md section 3, docs/Part02_Sites.md).

    python -m pipeline.sites.build            # run from the repository root

Nothing in data/sites.json is typed by hand. The seven sites with published coordinates come from the SOURCE_SITES
table below, each with the URL of the page that was read. The three terrain-aware "hero" points are computed from the
5 m PGDA tiles by rules in pipeline/site_pick.py. The script also writes pipeline/reports/sites_report.md with how each
point was obtained and what the second person must check.

`verified` is always false here. It becomes true only after P1 has independently checked the coordinates against
`coord_source` (docs/PHASES.md T1.4); this script never sets it.
"""
from __future__ import annotations

import json
import math
import pathlib
import sys

import numpy as np

from pipeline import geometry as geo
from pipeline import site_pick

ROOT = pathlib.Path(__file__).resolve().parent.parent.parent
SITES_PATH = ROOT / "data" / "sites.json"
REPORT_PATH = ROOT / "pipeline" / "reports" / "sites_report.md"
DEM_DIR = ROOT / "data" / "dem"
PGDA_PRODUCT_78 = "https://pgda.gsfc.nasa.gov/products/78"
LANDER_CLASSES = ("small", "medium", "large")
CATEGORIES = {"artemis_region", "apollo", "clps", "national", "custom"}
COORD_KINDS = {"touchdown", "target", "representative", "tile_centre"}
TIERS = {"terrain_20m", "geometric"}
NSSDC = "https://nssdc.gsfc.nasa.gov/planetary/lunar/lunar_sites.html"
NSSDC_NOTE = ("NSSDC lunar module position in the planetocentric mean Earth/polar axis frame (DE421), measured from LRO images "
              "(Wagner et al., Icarus 283, 2017). The NSSDC page was last updated 6 March 2017. Touchdown date not sourced in T1.4.")

# Sites whose coordinates are published. Every number below was read on the page named in coord_source.
SOURCE_SITES: list[dict] = [
    {"id": "im2_mons_mouton", "name": "IM-2 / Mons Mouton (touchdown)", "mission": "IM-2 (Athena)", "category": "clps",
     "lat_deg": -84.7906, "lon_deg_east": 29.1957, "coord_kind": "touchdown", "tier": "terrain_20m",
     "coord_source": "https://lroc.im-ldi.com/images/1408",
     "coord_note": "LROC post 'IM-2 Athena Seen Obliquely' (10 March 2025): the lander ended up on its side in a 20 m crater at 84.7906 S, 29.1957 E. "
                   "The pre-landing LROC page https://www.lroc.asu.edu/images/1401 gave an intended site of 84.78 S, 29.13 E; {intended_gap}",
     "date_landed_utc": "2025-03-06"},
    {"id": "apollo11", "name": "Apollo 11 (lunar module)", "mission": "Apollo 11", "category": "apollo",
     "lat_deg": 0.67416, "lon_deg_east": 23.47314, "coord_kind": "touchdown", "tier": "geometric",
     "coord_source": NSSDC, "coord_note": NSSDC_NOTE, "date_landed_utc": None},
    {"id": "apollo15", "name": "Apollo 15 (lunar module)", "mission": "Apollo 15", "category": "apollo",
     "lat_deg": 26.13239, "lon_deg_east": 3.63330, "coord_kind": "touchdown", "tier": "geometric",
     "coord_source": NSSDC, "coord_note": NSSDC_NOTE, "date_landed_utc": None},
    {"id": "apollo17", "name": "Apollo 17 (lunar module)", "mission": "Apollo 17", "category": "apollo",
     "lat_deg": 20.1911, "lon_deg_east": 30.7723, "coord_kind": "touchdown", "tier": "geometric",
     "coord_source": NSSDC, "coord_note": NSSDC_NOTE, "date_landed_utc": None},
    {"id": "change4", "name": "Chang'e-4 (far side)", "mission": "Chang'e-4", "category": "national",
     "lat_deg": -45.457, "lon_deg_east": 177.589, "coord_kind": "touchdown", "tier": "geometric",
     "coord_source": "https://www.lroc.asu.edu/posts/1087",
     "coord_note": "LROC post 'Chang'e 4 Lander Coordinates' (Mark Robinson, 11 January 2019): the lander set down on the plains of Von Karman crater at 45.457 S, 177.589 E, plus or minus 20 m, "
                   "located in a NAC image taken before the landing. The same page gives the landing date as 3 January 2019; no time of day was read.",
     "date_landed_utc": "2019-01-03"},
    {"id": "blue_ghost_1", "name": "Blue Ghost Mission 1 (Mare Crisium)", "mission": "Blue Ghost Mission 1", "category": "clps",
     "lat_deg": 18.56, "lon_deg_east": 61.81, "coord_kind": "target", "tier": "geometric",
     "coord_source": "https://www.lroc.im-ldi.com/images/1400",
     "coord_note": "LROC pre-landing page: the landing region is in eastern Mare Crisium, centred at 18.56 N, 61.81 E. This is the target region, not the touchdown point; "
                   "no touchdown coordinates were found in the LROC pages read. A later LROC post says the lander set down on 2 March 2025 about 4000 m from the centre of Mons Latreille "
                   "(https://lroc.im-ldi.com/image_tags/Robotic%20Spacecraft).",
     "date_landed_utc": "2025-03-02"},
    {"id": "im1_odysseus", "name": "IM-1 Odysseus", "mission": "IM-1", "category": "clps",
     "lat_deg": -80.13, "lon_deg_east": 1.44, "coord_kind": "touchdown", "tier": "geometric",
     "coord_source": "https://www.nasa.gov/missions/lro/nasas-lro-images-intuitive-machines-odysseus-lander/",
     "coord_note": "NASA: Odysseus came to rest at 80.13 S, 1.44 E, elevation 2,579 m, in a degraded 1 km crater where the slope is 12 degrees. NASA gives the landing as 22 February 2024 at 6:24 p.m. EST, "
                   "which is 23:24 UTC (EST is UTC-5; the conversion is ours). Stays geometric because the site is about 3 km from the edge of the 80 S DEM (docs/Part03).",
     "date_landed_utc": "2024-02-22T23:24:00Z"},
]

# Terrain-aware hero sites whose points are computed from 5 m PGDA tiles (docs/Part02_Sites.md).
TILE_SITES: list[dict] = [
    {"id": "shackleton_rim", "name": "Shackleton rim (representative point)", "tile": "Site04", "rule": "rim"},
    {"id": "peak_near_shackleton", "name": "Peak near Shackleton (representative point)", "tile": "Site07", "rule": "summit"},
    {"id": "malapert_massif", "name": "Malapert massif (representative point)", "tile": "Site23", "rule": "summit"},
]
TILE_BYTES = {"Site04": 40_980_806, "Site07": 40_980_808, "Site23": 70_586_804}  # sizes from the PGDA server, checked on download
SITE_ORDER = ["shackleton_rim", "peak_near_shackleton", "malapert_massif", "im2_mons_mouton", "apollo11", "apollo15", "apollo17", "change4", "blue_ghost_1", "im1_odysseus"]


# --------------------------------------------------------------------------- pure helpers
def great_circle_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Distance over the 1737.4 km sphere between two points, km."""
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dl = math.radians(lon2 - lon1)
    a = math.sin((p2 - p1) / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * geo.MOON_RADIUS_KM * math.asin(math.sqrt(a))


def horizon_files(site_id: str) -> dict[str, str]:
    return {c: f"horizon/{site_id}_{c}.json" for c in LANDER_CLASSES}


def tile_note(spec: dict, pt: dict) -> str:
    if spec["rule"] == "rim":
        how = (f"the highest smoothed point in the {pt['params']['rim_min_m'] / 1000:.0f} to {pt['params']['rim_max_m'] / 1000:.0f} km ring around the crater floor centre, "
               f"in the 5 m {spec['tile']} tile (rule: pipeline/site_pick.py, pick_rim_point)")
    else:
        how = f"the highest smoothed point in the 5 m {spec['tile']} tile, at least {pt['params']['edge_margin_m']:.0f} m from its edge (rule: pipeline/site_pick.py, pick_summit)"
    return (f"Representative point, not an official landing point: {how}. Surface elevation {pt['elev_pixel_m']:.1f} m, measured from the tile and assumed to be above the 1737.4 km sphere "
            f"(docs/CONTRACTS section 1; T1.5 confirms the reference). That this tile covers the named feature rests on docs/Part02_Sites.md and has not been checked against NASA's site list.")


def build_entries(tile_points: dict[str, dict]) -> list[dict]:
    """The ten entries in SITE_ORDER, with exactly the keys of CONTRACTS section 3. `tile_points` maps site id to a point dict
    holding lat_deg, lon_deg_east, elev_pixel_m and params."""
    by_id: dict[str, dict] = {}
    for spec in TILE_SITES:
        pt = tile_points[spec["id"]]
        by_id[spec["id"]] = {
            "id": spec["id"], "name": spec["name"], "mission": None, "category": "artemis_region",
            "lat_deg": round(pt["lat_deg"], 5), "lon_deg_east": round(pt["lon_deg_east"], 5),
            "coord_kind": "representative", "coord_source": f"{PGDA_PRODUCT_78} ({spec['tile']}_final_adj_5mpp_surf.tif)",
            "coord_note": tile_note(spec, pt), "tier": "terrain_20m", "frame": "MOON_ME",
            "horizon_files": horizon_files(spec["id"]), "date_landed_utc": None, "verified": False,
        }
    gap = great_circle_km(-84.78, 29.13, -84.7906, 29.1957)
    for src in SOURCE_SITES:
        e = {k: src[k] for k in ("id", "name", "mission", "category", "lat_deg", "lon_deg_east", "coord_kind", "coord_source")}
        e["coord_note"] = src["coord_note"].replace("{intended_gap}", f"the two positions are about {gap:.2f} km apart (derived over the 1737.4 km sphere).")
        e.update({"tier": src["tier"], "frame": "MOON_ME",
                  "horizon_files": horizon_files(src["id"]) if src["tier"] == "terrain_20m" else None,
                  "date_landed_utc": src["date_landed_utc"], "verified": False})
        by_id[src["id"]] = e
    return [by_id[i] for i in SITE_ORDER]


def validate_entries(entries: list[dict]) -> list[str]:
    """Problems with the catalogue against CONTRACTS section 3 and the T1.4 done-when line. Empty list means valid."""
    keys = ["id", "name", "mission", "category", "lat_deg", "lon_deg_east", "coord_kind", "coord_source", "coord_note", "tier", "frame", "horizon_files", "date_landed_utc", "verified"]
    problems: list[str] = []
    ids = [e.get("id") for e in entries]
    if len(entries) != 10:
        problems.append(f"expected 10 sites, found {len(entries)}")
    if len(set(ids)) != len(ids):
        problems.append("duplicate ids")
    for e in entries:
        sid = e.get("id", "?")
        if list(e.keys()) != keys:
            problems.append(f"{sid}: keys differ from CONTRACTS section 3: {list(e.keys())}")
            continue
        if not -90.0 <= e["lat_deg"] <= 90.0 or not -180.0 <= e["lon_deg_east"] <= 180.0:
            problems.append(f"{sid}: latitude or longitude out of range")
        if e["category"] not in CATEGORIES:
            problems.append(f"{sid}: bad category {e['category']!r}")
        if e["coord_kind"] not in COORD_KINDS:
            problems.append(f"{sid}: bad coord_kind {e['coord_kind']!r}")
        if e["tier"] not in TIERS:
            problems.append(f"{sid}: bad tier {e['tier']!r}")
        if e["frame"] != "MOON_ME":
            problems.append(f"{sid}: frame must be MOON_ME")
        if not str(e["coord_source"]).startswith("https://"):
            problems.append(f"{sid}: coord_source must start with a URL")
        if not str(e["coord_note"]).strip():
            problems.append(f"{sid}: coord_note is empty")
        if e["verified"] is not False:
            problems.append(f"{sid}: verified must be false until the second person has checked it")
        if e["tier"] == "terrain_20m":
            hf = e["horizon_files"]
            if not isinstance(hf, dict) or set(hf) != set(LANDER_CLASSES):
                problems.append(f"{sid}: a terrain-aware site needs horizon_files for small, medium and large")
            if e["lat_deg"] > -80.0:
                problems.append(f"{sid}: terrain-aware sites must lie inside the DEM (south of 80 S)")
        elif e["horizon_files"] is not None:
            problems.append(f"{sid}: a geometric site must have horizon_files null")
        if e["date_landed_utc"] is not None and not str(e["date_landed_utc"])[:4].isdigit():
            problems.append(f"{sid}: date_landed_utc is not an ISO date")
    return problems


# --------------------------------------------------------------------------- the tiles
def tile_point(spec: dict) -> dict:
    """Read a 5 m tile and apply the site's rule. Needs the tile in data/dem/."""
    import rasterio

    from pipeline.first_result import xy_to_lonlat

    path = DEM_DIR / f"{spec['tile']}_final_adj_5mpp_surf.tif"
    if not path.exists() or path.stat().st_size != TILE_BYTES[spec["tile"]]:
        raise FileNotFoundError(f"{path} is missing or not {TILE_BYTES[spec['tile']]:,} bytes")
    with rasterio.open(path) as ds:
        z = ds.read(1)
        x0, y0, res = ds.transform.c, ds.transform.f, ds.transform.a
        crs, bounds = ds.crs, tuple(ds.bounds)
        pick = site_pick.pick_rim_point(z, x0, y0, res) if spec["rule"] == "rim" else site_pick.pick_summit(z, x0, y0, res)
        lon, lat = xy_to_lonlat(crs, pick["x_m"], pick["y_m"])
        out = {**pick, "lat_deg": lat, "lon_deg_east": lon, "tile": spec["tile"], "bytes": path.stat().st_size,
               "shape": z.shape, "bounds": bounds, "z_min": float(z.min()), "z_max": float(z.max())}
    return out


def render_report(entries: list[dict], points: dict[str, dict], generated_utc: str) -> str:
    L: list[str] = []
    add = L.append
    add("# Site catalogue (T1.4)")
    add("")
    add(f"Generated {generated_utc} by `python -m pipeline.sites.build`. Do not edit by hand; rerun the script. Output: `data/sites.json`.")
    add("")
    add("**Every site has `verified: false`.** It becomes true only after P1 independently checks the coordinates against the source URL (`docs/PHASES.md` T1.4). The table below is the checklist for that.")
    add("")
    add("| # | Site | Latitude | East longitude | Kind | Tier | Source to check against |")
    add("|---|---|---|---|---|---|---|")
    for i, e in enumerate(entries, 1):
        add(f"| {i} | {e['name']} | {e['lat_deg']} | {e['lon_deg_east']} | {e['coord_kind']} | {e['tier']} | {e['coord_source']} |")
    add("")
    add("## Tile-derived points")
    add("")
    add("These three come from the 5 m PGDA tiles by fixed rules (`pipeline/site_pick.py`); the rules were written before the Site07 and Site23 tiles were opened.")
    add("")
    add("| Site | Tile | Tile bytes | Rule | Surface elevation (m) | Smoothed (m) | Distance to tile edge (m) |")
    add("|---|---|---|---|---|---|---|")
    for spec in TILE_SITES:
        p = points[spec["id"]]
        edge = f"{p['distance_to_tile_edge_m']:.0f}" if "distance_to_tile_edge_m" in p else "not recorded for the rim rule"
        add(f"| {spec['name']} | {spec['tile']} | {p['bytes']:,} | {spec['rule']} | {p['elev_pixel_m']:.1f} | {p['elev_smoothed_m']:.1f} | {edge} |")
    add("")
    for spec in TILE_SITES:
        p = points[spec["id"]]
        if spec["rule"] == "summit":
            add(f"- **{spec['name']}**: the tile's highest smoothed cell is {p['tile_max_smoothed_m']:.1f} m; the chosen cell is {p['elev_smoothed_m']:.1f} m and sits {p['distance_to_tile_edge_m']:.0f} m from the nearest tile edge."
                + (" **It is at the edge margin: the highest ground may continue beyond this tile.**" if p["distance_to_tile_edge_m"] < 1000 else ""))
    add("")
    add("## What this does not claim")
    add("")
    add("- The three tile-derived points are representative points inside named regions, not official landing points. Highest ground says nothing about slopes or hazards.")
    add("- That tile Site04, Site07 and Site23 are Shackleton rim, Peak near Shackleton and Malapert massif comes from `docs/Part02_Sites.md`; it has not been checked against NASA's site list (unverified).")
    add("- Blue Ghost Mission 1 is the pre-landing target, not the touchdown point. No touchdown coordinates were found.")
    add("- Landing dates are filled only where a source page stated one; Apollo dates are left empty and belong to T5.5. Chang'e-4 and IM-2 have dates without a time of day.")
    add("- `horizon_files` lists the small, medium and large file names the contract expects. Only the medium files will exist after T1.6; the others arrive with T5.8.")
    add("- The longitude of a point a few kilometres from the pole is very sensitive to position; use the coordinates together with their latitude.")
    add("")
    return "\n".join(L)


def main() -> int:
    import datetime

    points = {spec["id"]: tile_point(spec) for spec in TILE_SITES}
    entries = build_entries(points)
    problems = validate_entries(entries)
    if problems:
        print("The catalogue is not valid:\n - " + "\n - ".join(problems))
        return 1
    SITES_PATH.parent.mkdir(parents=True, exist_ok=True)
    SITES_PATH.write_text(json.dumps(entries, indent=2, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")
    REPORT_PATH.parent.mkdir(parents=True, exist_ok=True)
    REPORT_PATH.write_text(render_report(entries, points, datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")), encoding="utf-8", newline="\n")
    print(f"Wrote {SITES_PATH.relative_to(ROOT)}: {len(entries)} sites, all verified=false")
    return 0


if __name__ == "__main__":
    sys.exit(main())
