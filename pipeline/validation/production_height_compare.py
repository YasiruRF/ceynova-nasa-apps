"""Supplementary T1.9 comparison at format-2 profile observer altitudes.

Run: python -m pipeline.validation.production_height_compare [--offline]
The original zero-altitude validator, report and cache entries are not changed.
No DEM is needed: ground values come from the migrated profiles, not a new sample.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import pathlib

from pipeline import horizons as hz
from pipeline.horizon import profile as pf
from pipeline.validation import horizons_compare as baseline

ROOT = baseline.ROOT
REPORT = pathlib.Path(__file__).with_name("production_height_table.md")
HORIZON_DIR = ROOT / "data" / "horizon"
APOLLO_OBSERVER_HEIGHT_M = 2.0  # Explicit medium geometric assumption, NOT a measured mast height.


def select_observers(entries: list[dict], horizon_dir: pathlib.Path, times) -> list[dict]:
    """Require the exact medium profiles; never turn missing terrain into zero ground."""
    sites = baseline.select_sites(entries)
    original = {s["id"]: s for s in entries}
    for site in sites:
        source = original[site["id"]]
        site["source_lat_deg"] = source["lat_deg"]
        site["source_lon_deg_east"] = source["lon_deg_east"]
        if site["id"] == "apollo11":
            # The control case of this comparison is the geometric assumption, whatever the catalogue now holds: since T5.11
            # Apollo 11 has a 60 m SLDEM2015 horizon, which this frozen T1.9 comparison (and its caches) deliberately does not use.
            if source.get("tier") not in ("geometric", "terrain_60m"):
                raise ValueError("Apollo 11 must be geometric or terrain_60m in the catalogue")
            ground, height = 0.0, APOLLO_OBSERVER_HEIGHT_M
            site.update(profile=None, profile_sha256=None, height_source="ASSUMPTION: zero ground, 2 m medium observer")
        else:
            relative = (source.get("horizon_files") or {}).get("medium")
            if not isinstance(relative, str) or source.get("tier") != "terrain_20m":
                raise ValueError(f"{site['id']}: a medium terrain profile is required")
            parts = pathlib.PurePosixPath(relative).parts
            if len(parts) != 2 or parts[0] != "horizon" or parts[1] != f"{site['id']}_medium.json":
                raise ValueError(f"{site['id']}: unexpected horizon path")
            path = horizon_dir / parts[1]
            doc = pf.read_profile(path)
            if (doc["site_id"] != site["id"] or doc["lander_class"] != "medium"
                    or doc["lat_deg"] != source["lat_deg"] or doc["lon_deg_east"] != source["lon_deg_east"]):
                raise ValueError(f"{site['id']}: profile site, class or coordinates do not match catalogue")
            if doc["dem"]["frame"] != "MOON_ME" or doc["dem"]["resolution_m"] != 20:
                raise ValueError(f"{site['id']}: expected the migrated MOON_ME 20 m profile")
            ground, height = doc["ground_elevation_m"], doc["observer_height_m"]
            site.update(profile=relative, profile_sha256=hashlib.sha256(path.read_bytes()).hexdigest(),
                        height_source="DERIVED: bilinear LOLA ground + assumed observer height")
        total = ground + height
        if not math.isfinite(total):
            raise ValueError(f"{site['id']}: nonfinite total altitude")
        # Read back the exact client serialization, including km -> m conversion.
        params = hz.build_params("sun", source["lon_deg_east"], source["lat_deg"], total / 1000, list(times))
        lon, lat, altitude_km = map(float, params["SITE_COORD"].strip("'").split(","))
        site.update(ground_elevation_m=ground, observer_height_m=height, total_altitude_m=total,
                    lat_deg=lat, lon_deg_east=lon, altitude_m=altitude_km * 1000,
                    site_coord=params["SITE_COORD"])
    return sites


def retrieve_reply(site, body, times, offline):
    params = hz.build_params(body, site["lon_deg_east"], site["lat_deg"], site["altitude_m"] / 1000, list(times))
    if params["SITE_COORD"] != site["site_coord"]:
        raise ValueError("effective observer no longer matches its serialized query")
    label = f"t19_production_medium_{site['id']}_{body}"
    path = hz.cache_path(params, label)
    if offline and not path.is_file():
        raise FileNotFoundError(f"production-height offline cache miss: {path.name}")
    raw = hz.fetch(params, label)
    headers = baseline.validate_headers(raw, params, body)
    return raw, {"site_id": site["id"], "body": body, "cache": path.name, "params": params,
                 "sha256": hashlib.sha256(raw.encode("utf-8")).hexdigest(), "headers": headers}


def compare_observers(sites, times, calculate, *, offline=False, threshold_deg=0.05):
    """Reuse baseline parsing, comparisons and completeness; keep a separate cache namespace."""
    times = baseline.normalize_times(times)
    result = dict(sites=sites, times=times, threshold_deg=threshold_deg, comparisons=[],
                  responses=[], errors=[], kernels=[], catalogue_sha256=None, rounding_effects=[])
    for site in sites:
        for body in baseline.BODIES:
            try:
                raw, provenance = retrieve_reply(site, body, times, offline)
                references = baseline.match_rows(raw, times)
                batch, rounding = [], []
                for stamp in times:
                    effective = calculate(site, body, stamp)
                    full = calculate({**site, "lat_deg": site["source_lat_deg"],
                                      "lon_deg_east": site["source_lon_deg_east"],
                                      "altitude_m": site["total_altitude_m"]}, body, stamp)
                    batch.extend(baseline.compare_case(site, body, stamp, effective, references[stamp], threshold_deg))
                    for quantity, unit, key in baseline.QUANTITIES:
                        delta = (baseline.angle_difference(full[key], effective[key]) if quantity == "azimuth"
                                 else full[key] - effective[key])
                        rounding.append(dict(site_id=site["id"], body=body, utc=stamp.isoformat(),
                                             quantity=quantity, unit=unit, difference=delta))
                result["comparisons"].extend(batch)
                result["rounding_effects"].extend(rounding)
                result["responses"].append(provenance)
            except (OSError, ValueError, RuntimeError) as exc:
                result["errors"].append(f"{site['id']}/{body}: {exc}")
    return result


def run(catalogue=baseline.CATALOGUE, horizon_dir=HORIZON_DIR, times=None, *, offline=False):
    from pipeline import first_result as fr, geometry as geo
    from pipeline.kernel_check import EXPECTED_KERNELS, KERNEL_DIR, META, repo_root_cwd
    import spiceypy as sp

    times = baseline.normalize_times(fr.UTC_TIMES if times is None else times)
    sites = select_observers(baseline.load_catalogue(catalogue), horizon_dir, times)
    missing = [name for name, size in EXPECTED_KERNELS.items()
               if not (KERNEL_DIR / name).is_file() or (KERNEL_DIR / name).stat().st_size != size]
    if missing:
        raise FileNotFoundError("missing or wrong-size SPICE kernels: " + ", ".join(missing))
    with repo_root_cwd():
        sp.kclear()
        try:
            sp.furnsh(META)
            epochs = {t: sp.str2et(t.strftime("%Y-%m-%dT%H:%M:%S")) for t in times}
            vectors = {(b, t): geo.body_vector_moon_me(b, epochs[t]) for b in baseline.BODIES for t in times}

            def calculate(site, body, stamp):
                return fr.spice_sky(body, epochs[stamp], site["lat_deg"], site["lon_deg_east"],
                                    site["altitude_m"], vector=vectors[body, stamp])

            result = compare_observers(sites, times, calculate, offline=offline, threshold_deg=fr.THRESHOLD_DEG)
        except sp.utils.exceptions.SpiceyError as exc:
            raise RuntimeError(f"SPICE production-height comparison failed: {exc}") from exc
        finally:
            sp.kclear()
    result["catalogue_sha256"] = hashlib.sha256(catalogue.read_bytes()).hexdigest()
    result["kernels"] = [{"name": n, "bytes": s, "sha256": hashlib.sha256((KERNEL_DIR / n).read_bytes()).hexdigest()}
                         for n, s in sorted(EXPECTED_KERNELS.items())]
    return result


def render_report(result):
    complete = baseline.complete(result)
    flagged = [r for r in result["comparisons"] if r["investigate"]]
    status = "INCOMPLETE" if not complete else "INVESTIGATION REQUIRED" if flagged else "COMPLETE"
    lines = ["# Production-height Horizons comparison (supplementary T1.9)", "",
             f"**{status}.** {len(result['comparisons'])} of 80 required quantity comparisons recorded.", "",
             "Generated by python -m pipeline.validation.production_height_compare; do not edit by hand.",
             "The original zero-altitude T1.9 baseline is unchanged. This report uses four migrated medium profiles",
             "and an explicit Apollo 11 geometric assumption (zero ground + 2 m observer = 2 m total).", "",
             "## Observer inputs", "",
             "Ground is relative to the 1737.4 km sphere. Terrain ground is derived by bilinear interpolation of NASA LOLA data;",
             "the medium 2 m observer height is an assumption. Coordinates retain their catalogue verification status.",
             "Horizons SITE_COORD uses east longitude/latitude to 8 decimal degrees and altitude to 6 decimal km.",
             "SPICE uses those exact serialized inputs. Full-precision application inputs remain unchanged.", "",
             "| Site | Ground m | Observer m | Full total m | Effective total m | Effective minus full m | Effective minus full lat/lon deg | SITE_COORD |",
             "|---|---|---|---|---|---|---|---|"]
    for s in result["sites"]:
        values = (s["id"], repr(s["ground_elevation_m"]), repr(s["observer_height_m"]), repr(s["total_altitude_m"]),
                  repr(s["altitude_m"]), f"{s['altitude_m']-s['total_altitude_m']:+.12g}",
                  f"{s['lat_deg']-s['source_lat_deg']:+.12g} / {s['lon_deg_east']-s['source_lon_deg_east']:+.12g}", s["site_coord"])
        lines.append("| " + " | ".join(map(baseline.cell, values)) + " |")
    lines.extend(["", "## Conventions and limits", "",
                  "- MOON_ME / LT+S, the established T1.2 geometry and the original two UTC timestamps (unless --times is supplied).",
                  "- Validation disk radii: Sun 695700 km; Earth equatorial 6378.137 km. The app's 6371 km mean Earth radius is unchanged.",
                  f"- Investigate azimuth/elevation differences above {result['threshold_deg']} degrees; other quantities have no invented pass threshold.",
                  "- This checks celestial geometry at supplied observer altitudes, not independent DEM truth, terrain shadows, visibility intervals or safety.",
                  "- Local DE440s and Horizons ephemeris/model differences are not isolated; unexplained discrepancies remain unexplained.",
                  "- Cache labels start t19_production_medium_; no zero-altitude cache entry or historical report is overwritten.",
                  "", "Reproduce offline: python -m pipeline.validation.production_height_compare --offline --times "
                  + " ".join(t.isoformat() for t in result["times"]), "",
                  "## Comparisons (SPICE minus Horizons)", "",
                  "| Site | UTC | Body | Quantity | Unit | SPICE | Horizons | Difference | Investigation |",
                  "|---|---|---|---|---|---|---|---|---|"])
    for r in result["comparisons"]:
        values = (r["site_id"], r["utc"], r["body"], r["quantity"], r["unit"], f"{r['spice']:.9f}",
                  f"{r['horizons']:.9f}", f"{r['difference']:+.9f}", "REQUIRED" if r["investigate"] else "")
        lines.append("| " + " | ".join(map(baseline.cell, values)) + " |")
    lines.extend(["", "## Differences and completeness", ""])
    lines.append("COMPLETE describes comparison coverage and the angular investigation check; it does not close the range/size residuals.")
    lines.extend("- " + baseline.cell(error) for error in result["errors"])
    if not complete:
        lines.append("Missing comparisons have not passed.")
    for quantity, unit, _ in baseline.QUANTITIES:
        diffs = [abs(r["difference"]) for r in result["comparisons"] if r["quantity"] == quantity]
        rounding = [abs(r["difference"]) for r in result["rounding_effects"] if r["quantity"] == quantity]
        if diffs:
            lines.append(f"- Maximum absolute {quantity} difference: {max(diffs):.12g} {unit}.")
            if quantity == "range":
                lines.append("  The range residual remains unexplained; no acceptance threshold or correction was invented.")
        if rounding:
            lines.append(f"- Maximum full-input minus query-rounded SPICE {quantity} effect: {max(rounding):.12g} {unit}.")
    lines.extend(["", "## Provenance", "", f"Catalogue SHA-256: {result['catalogue_sha256']}"])
    for s in result["sites"]:
        lines.append(f"- {s['id']}: {s['height_source']}; profile {s['profile']}; SHA-256 {s['profile_sha256']}; "
                     f"coordinate source {s['coord_source']}; verified={s['verified']} ({s['coord_kind']}).")
    for k in result["kernels"]:
        lines.append(f"- {k['name']}: {k['bytes']} bytes; SHA-256 {k['sha256']}.")
    for reply in result["responses"]:
        lines.extend(["", f"### {reply['site_id']} / {reply['body']}",
                      f"Cache: pipeline/reports/horizons_raw/{reply['cache']}; SHA-256 {reply['sha256']}",
                      f"Source: {hz.API_URL}", "", "Query: " + json.dumps(reply["params"], sort_keys=True)])
        lines.extend(f"- {k}: {v}" for k, v in reply["headers"].items())
    return "\n".join(lines) + "\n"


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--catalogue", type=pathlib.Path, default=baseline.CATALOGUE)
    parser.add_argument("--horizon-dir", type=pathlib.Path, default=HORIZON_DIR)
    parser.add_argument("--out", type=pathlib.Path, default=REPORT)
    parser.add_argument("--offline", action="store_true")
    parser.add_argument("--times", nargs=2)
    args = parser.parse_args(argv)
    # Protect historical evidence even if an output path is supplied accidentally.
    if args.out.resolve() == baseline.REPORT.resolve() or hz.CACHE_DIR.resolve() in args.out.resolve().parents:
        parser.error("output must be separate from the baseline report and raw cache")
    try:
        import datetime as dt
        times = [dt.datetime.fromisoformat(t) for t in args.times] if args.times else None
        result = run(args.catalogue, args.horizon_dir, times, offline=args.offline)
        text = render_report(result)
        code = 2 if not baseline.complete(result) else 1 if any(r["investigate"] for r in result["comparisons"]) else 0
    except (OSError, ValueError, RuntimeError, ImportError) as exc:
        text = "# Production-height Horizons comparison\n\n**INCOMPLETE.** " + baseline.cell(exc) + "\n"
        code = 2
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(text, encoding="utf-8", newline="\n")
    print(f"Wrote {args.out}: " + {0: "complete", 1: "investigation required", 2: "INCOMPLETE"}[code])
    return code


if __name__ == "__main__":
    raise SystemExit(main())
