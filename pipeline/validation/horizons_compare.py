"""T1.9: compare five catalogue sites with Horizons at T1.2's two UTC times.

Run from the repository root: python -m pipeline.validation.horizons_compare
Use --offline to require saved replies. No terrain data is needed. The approved
observer is 0 m above the reference sphere at every site, NOT above local ground.
Scientific imports are deferred so input, matching and reporting tests run offline.
"""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import math
import pathlib
import re
import sys
from decimal import Decimal

from pipeline import horizons as hz

ROOT = pathlib.Path(__file__).resolve().parents[2]
CATALOGUE = ROOT / "data" / "sites.json"
REPORT = pathlib.Path(__file__).with_name("horizons_table.md")
REQUIRED_SITE_IDS = (
    "shackleton_rim", "peak_near_shackleton", "malapert_massif",
    "im2_mons_mouton", "apollo11",
)
BODIES = ("sun", "earth")
ALTITUDE_M = 0.0  # User-approved assumption: altitude above the 1737.4 km sphere.
QUANTITIES = (
    ("azimuth", "deg", "az_deg"), ("elevation", "deg", "el_deg"),
    ("angular radius", "deg", "angrad_deg"), ("range", "km", "dist_km"),
)
UTC = dt.timezone.utc
MONTHS = {name: i for i, name in enumerate(
    ("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"), 1)}


def finite_number(value, label: str) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
        raise ValueError(f"{label}: expected a finite number")
    return float(value)


def load_catalogue(path: pathlib.Path) -> list[dict]:
    entries = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(entries, list) or not entries:
        raise ValueError("catalogue must be a nonempty JSON array")
    seen = set()
    for entry in entries:
        if not isinstance(entry, dict):
            raise ValueError("catalogue entries must be objects")
        sid = entry.get("id")
        if not isinstance(sid, str) or not re.fullmatch(r"[a-z0-9_-]+", sid):
            raise ValueError("catalogue entry has an invalid id")
        if sid in seen:
            raise ValueError(f"duplicate catalogue id: {sid}")
        seen.add(sid)
    return entries


def select_sites(entries: list[dict], site_ids=REQUIRED_SITE_IDS) -> list[dict]:
    """Select explicitly, never query the whole catalogue or search by fuzzy names."""
    if not site_ids or len(set(site_ids)) != len(site_ids):
        raise ValueError("site selection must be nonempty and unique")
    by_id = {}
    for entry in entries:
        sid = entry["id"]
        if sid in by_id:
            raise ValueError(f"duplicate catalogue id: {sid}")
        by_id[sid] = entry
    missing = set(site_ids) - by_id.keys()
    if missing:
        raise ValueError("missing required sites: " + ", ".join(sorted(missing)))
    sites = []
    for sid in site_ids:
        site = dict(by_id[sid])
        for key in ("name", "coord_source", "coord_note"):
            if not isinstance(site.get(key), str) or not site[key].strip():
                raise ValueError(f"{sid}: missing {key}")
        if not site["coord_source"].startswith("https://") or site.get("frame") != "MOON_ME":
            raise ValueError(f"{sid}: expected a source URL and MOON_ME frame")
        if not isinstance(site.get("verified"), bool):
            raise ValueError(f"{sid}: missing boolean verified flag")
        if site.get("coord_kind") not in {"touchdown", "target", "representative", "tile_centre"}:
            raise ValueError(f"{sid}: invalid coord_kind")
        lat = finite_number(site.get("lat_deg"), f"{sid} latitude")
        lon = finite_number(site.get("lon_deg_east"), f"{sid} longitude")
        if not -90 < lat < 90 or not -180 <= lon <= 180:
            raise ValueError(f"{sid}: coordinates out of range (azimuth is undefined at a pole)")
        # Match the precision sent by the existing Horizons client for both systems.
        site.update(lat_deg=round(lat, 8), lon_deg_east=round(lon, 8), altitude_m=ALTITUDE_M)
        sites.append(site)
    return sites


def normalize_times(times) -> tuple[dt.datetime, dt.datetime]:
    if len(times) != 2:
        raise ValueError("exactly two UTC-aware timestamps are required")
    normalized = []
    for stamp in times:
        if not isinstance(stamp, dt.datetime) or stamp.utcoffset() is None:
            raise ValueError("timestamps must be timezone-aware")
        stamp = stamp.astimezone(UTC)
        if stamp.microsecond:
            raise ValueError("use whole-second timestamps to match Horizons output unambiguously")
        if stamp.year < 1962:
            raise ValueError("this UTC harness does not compare Horizons' pre-1962 UT1 times")
        normalized.append(stamp)
    if normalized[0] == normalized[1]:
        raise ValueError("the two timestamps must be different")
    return tuple(sorted(normalized))


def parse_time_tag(text: str) -> dt.datetime:
    """Parse Horizons' English month names independently of the machine locale."""
    match = re.fullmatch(r"(\d{4})-([A-Z][a-z]{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,6}))?", text)
    if not match or match[2] not in MONTHS:
        raise ValueError(f"invalid Horizons UTC tag: {text!r}")
    return dt.datetime(int(match[1]), MONTHS[match[2]], int(match[3]), int(match[4]),
                       int(match[5]), int(match[6]), int((match[7] or "").ljust(6, "0")), tzinfo=UTC)


def angle_difference(a: float, b: float) -> float:
    return (a - b + 180.0) % 360.0 - 180.0


def match_rows(raw: str, times) -> dict[dt.datetime, hz.HorizonsRow]:
    """An exact join by UTC instant, rejecting extra, duplicate and missing rows."""
    if raw.count("$$SOE") != 1 or raw.count("$$EOE") != 1:
        raise ValueError("Horizons reply must contain exactly one complete table")
    rows = {}
    for row in hz.parse_observer_table(raw):
        stamp = parse_time_tag(row.time_tag)
        if stamp in rows:
            raise ValueError(f"duplicate Horizons timestamp: {stamp.isoformat()}")
        for key in ("az_deg", "el_deg", "ang_diam_arcsec", "range_km", "range_rate_km_s"):
            finite_number(getattr(row, key), f"Horizons {key}")
        if not (0 <= row.az_deg < 360 and -90 <= row.el_deg <= 90
                and 0 < row.ang_diam_arcsec <= 360 * 3600 and row.range_km > 0):
            raise ValueError("Horizons row contains out-of-range values")
        rows[stamp] = row
    if set(rows) != set(times):
        missing, extra = set(times) - rows.keys(), rows.keys() - set(times)
        raise ValueError(f"Horizons timestamp mismatch: missing={sorted(missing)}, extra={sorted(extra)}")
    return rows


def validate_headers(raw: str, params: dict, body: str) -> dict[str, str]:
    """Reject replies for a different observer, target, frame or unit convention."""
    headers = {}
    for key in ("Target body name", "Center body name", "Center geodetic", "Center pole/equ",
                "Center radii", "Atmos refraction", "Target radii"):
        match = re.search(rf"^{re.escape(key)}\s*:\s*(.+)$", raw, re.M)
        if not match:
            raise ValueError(f"Horizons reply missing header: {key}")
        headers[key] = " ".join(match[1].split())
    if f"({hz.BODY_IDS[body]})" not in headers["Target body name"] or "(301)" not in headers["Center body name"]:
        raise ValueError("Horizons reply has the wrong target or centre")
    if "MEAN_ME" not in headers["Center pole/equ"] or "East-longitude positive" not in headers["Center pole/equ"]:
        raise ValueError("Horizons reply has the wrong lunar frame")
    if headers["Atmos refraction"] != "NO (AIRLESS)":
        raise ValueError("Horizons reply must be airless")
    if not re.search(r"Azi_+\(a-app\)_+Elev\s+Ang-diam\s+delta\s+deldot", raw):
        raise ValueError("Horizons reply has unexpected quantity columns")
    if "RANGE_UNITS" not in params or params["RANGE_UNITS"] != "'KM'":
        raise ValueError("Horizons range must be requested in km")
    radii = headers["Center radii"].split("km", 1)[0].split(",")
    if len(radii) != 3 or any(float(r) != 1737.4 for r in radii):
        raise ValueError("Horizons centre is not the contracted 1737.4 km sphere")
    actual = headers["Center geodetic"].split("{", 1)[0].strip().split(",")
    expected = params["SITE_COORD"].strip("'").split(",")
    if len(actual) != 3:
        raise ValueError("malformed Horizons observer coordinates")
    for index, (a, b) in enumerate(zip(actual, expected)):
        # Horizons can print .67416 and -4.31358E-13 (a nominally zero
        # altitude after its Cartesian round-trip). Accept both numeric forms.
        if not re.fullmatch(r"[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[Ee][-+]?\d+)?", a.strip()):
            raise ValueError("malformed Horizons observer coordinates")
        rounding = float(Decimal(1).scaleb(Decimal(a.strip()).as_tuple().exponent)) / 2
        delta = angle_difference(float(a), float(b)) if index == 0 else float(a) - float(b)
        # Header rounding plus a conservative 32 ULP allowance for the
        # spherical/Cartesian round-trip, at angular or lunar-radius scale.
        # This is metadata precision, not a scientific acceptance threshold.
        floating_error = 32 * math.ulp(360.0 if index < 2 else 1737.4)
        if not math.isfinite(delta) or abs(delta) > rounding + floating_error:
            raise ValueError("Horizons observer coordinates do not match the query")
    return headers


def retrieve_reply(site: dict, body: str, times, offline: bool) -> tuple[str, dict]:
    params = hz.build_params(body, site["lon_deg_east"], site["lat_deg"], site["altitude_m"] / 1000, list(times))
    label = f"t19_{site['id']}_{body}"
    path = hz.cache_path(params, label)
    if not path.exists():
        # The query digest is shared with T1.2, regardless of its display label.
        digest = path.stem.rsplit("_", 1)[1]
        candidates = sorted(hz.CACHE_DIR.glob(f"*_{digest}.txt"))
        if candidates:
            path = candidates[0]
    if path.exists():
        raw = path.read_text(encoding="utf-8")
    elif offline:
        raise FileNotFoundError(f"offline cache miss for {site['id']}/{body}: {path.name}")
    else:
        raw = hz.fetch(params, label)
    headers = validate_headers(raw, params, body)
    return raw, {"site_id": site["id"], "body": body, "cache": path.name, "params": params,
                 "sha256": hashlib.sha256(raw.encode("utf-8")).hexdigest(), "headers": headers}


def compare_case(site: dict, body: str, stamp: dt.datetime, spice: dict,
                 reference: hz.HorizonsRow, threshold_deg: float) -> list[dict]:
    for _, _, key in QUANTITIES:
        finite_number(spice.get(key), f"SPICE {key}")
    if not (0 <= spice["az_deg"] < 360 and -90 <= spice["el_deg"] <= 90
            and 0 < spice["angrad_deg"] <= 180 and spice["dist_km"] > 0):
        raise ValueError("SPICE returned out-of-range sky values")
    values = (reference.az_deg, reference.el_deg, reference.ang_diam_arcsec / 7200, reference.range_km)
    rows = []
    for (quantity, unit, key), theirs in zip(QUANTITIES, values):
        mine = finite_number(spice.get(key), f"SPICE {key}")
        difference = angle_difference(mine, theirs) if quantity == "azimuth" else mine - theirs
        rows.append({"site_id": site["id"], "utc": stamp.isoformat(), "body": body,
                     "quantity": quantity, "unit": unit, "spice": mine, "horizons": theirs,
                     "difference": difference,
                     "investigate": quantity in {"azimuth", "elevation"} and abs(difference) > threshold_deg})
    return rows


def compare_sites(sites, times, threshold_deg, calculate, *, offline=False) -> dict:
    """One parameter-driven algorithm. `calculate` is the existing SPICE adapter."""
    times = normalize_times(times)
    threshold_deg = finite_number(threshold_deg, "G1 threshold")
    if threshold_deg <= 0:
        raise ValueError("G1 threshold must be positive")
    result = {"sites": sites, "times": times, "threshold_deg": threshold_deg,
              "comparisons": [], "responses": [], "errors": [], "kernels": [], "catalogue_sha256": None}
    for site in sites:
        for body in BODIES:
            try:
                raw, provenance = retrieve_reply(site, body, times, offline)
                matched = match_rows(raw, times)
                batch = []
                for stamp in times:
                    batch.extend(compare_case(site, body, stamp, calculate(site, body, stamp), matched[stamp], threshold_deg))
                result["comparisons"].extend(batch)
                result["responses"].append(provenance)
            except (OSError, ValueError, RuntimeError) as exc:
                result["errors"].append(f"{site['id']}/{body}: {exc}")
    return result


def run(catalogue: pathlib.Path = CATALOGUE, times=None, *, offline=False) -> dict:
    sites = select_sites(load_catalogue(catalogue))
    # Reuse G1's dates, threshold and calculation without executing its tile workflow.
    from pipeline import first_result as fr
    from pipeline import geometry as geo
    from pipeline.kernel_check import EXPECTED_KERNELS, KERNEL_DIR, META, repo_root_cwd
    import spiceypy as sp

    times = normalize_times(fr.UTC_TIMES if times is None else times)
    missing = [name for name, size in EXPECTED_KERNELS.items()
               if not (KERNEL_DIR / name).is_file() or (KERNEL_DIR / name).stat().st_size != size]
    if missing:
        raise FileNotFoundError("missing or wrong-size SPICE kernels: " + ", ".join(missing))
    with repo_root_cwd():
        sp.kclear()
        try:
            sp.furnsh(META)
            # Check coverage before any NASA requests and share the four global
            # body vectors across all sites. Only the observer position changes.
            epochs = {stamp: sp.str2et(stamp.strftime("%Y-%m-%dT%H:%M:%S")) for stamp in times}
            vectors = {(body, stamp): geo.body_vector_moon_me(body, epochs[stamp])
                       for body in BODIES for stamp in times}

            def calculate(site, body, stamp):
                return fr.spice_sky(body, epochs[stamp], site["lat_deg"], site["lon_deg_east"], site["altitude_m"],
                                    vector=vectors[body, stamp])

            result = compare_sites(sites, times, fr.THRESHOLD_DEG, calculate, offline=offline)
        except sp.utils.exceptions.SpiceyError as exc:
            raise RuntimeError(f"SPICE calculation failed before comparison: {exc}") from exc
        finally:
            sp.kclear()
    result["catalogue_sha256"] = hashlib.sha256(catalogue.read_bytes()).hexdigest()
    result["kernels"] = [{"name": name, "bytes": size, "sha256": hashlib.sha256((KERNEL_DIR / name).read_bytes()).hexdigest()}
                         for name, size in sorted(EXPECTED_KERNELS.items())]
    return result


def complete(result: dict) -> bool:
    expected = {(s["id"], t.isoformat(), b, q) for s in result["sites"]
                for t in result["times"] for b in BODIES for q, _, _ in QUANTITIES}
    actual = [(r["site_id"], r["utc"], r["body"], r["quantity"]) for r in result["comparisons"]]
    return bool(expected) and not result["errors"] and len(actual) == len(expected) and set(actual) == expected


def cell(value) -> str:
    return str(value).replace("|", "\\|").replace("\n", " ").replace("\r", " ")


def render_report(result: dict) -> str:
    rows = result["comparisons"]
    flagged = [r for r in rows if r["investigate"]]
    status = "INCOMPLETE" if not complete(result) else ("INVESTIGATION REQUIRED" if flagged else "COMPLETE")
    lines = ["# Horizons validation harness (T1.9)", "", f"**{status}.** {len(rows)} quantity comparisons recorded.", "",
             "Generated by `python -m pipeline.validation.horizons_compare`; do not edit by hand.",
             "A complete default run requires 5 sites × 2 UTC timestamps × 2 bodies × 4 quantities = 80 comparisons.", "",
             "## Inputs and conventions", "",
             "- **Assumption (approved):** every observer is 0 m above the 1737.4 km reference sphere. "
             "This is not local terrain elevation or mast height; the ground at these coordinates may be higher or lower.",
             "- Catalogue coordinates and their source/verification labels are preserved. Unverified coordinates remain unverified.",
             "- Shared T1.2 geometry: `spkezr(body, et, 'MOON_ME', 'LT+S', 'MOON')`, followed by site-vector subtraction. "
             "No additional light-time rotation. Latitude is planetocentric; longitude east-positive; azimuth clockwise from north.",
             "- Defaults reuse `pipeline.first_result.UTC_TIMES`; the exact selected timestamps below are UTC.",
             "- Angular radius (degrees) = Horizons equatorial angular diameter (arcseconds) / 7200.",
             "- Validation disk radii reuse T1.2: Sun 695700 km, Earth equatorial 6378.137 km. "
             "The application's Earth mean-radius assumption is 6371 km; it is not changed to improve this comparison.",
             "- All differences are SPICE minus Horizons (derived); azimuth differences wrap to [-180, 180) degrees.",
             f"- G1 investigation threshold: {result['threshold_deg']} degrees for azimuth/elevation only. "
             "Angular-radius and range differences are reported without invented acceptance thresholds.",
             f"- Catalogue SHA-256: `{result['catalogue_sha256'] or 'unavailable'}`.", ""]
    lines.extend(f"- Selected UTC: `{t.isoformat()}`" for t in result["times"])
    if result["times"]:
        lines.extend(["", "Reproduce these timestamps with cached replies:", "", "```text",
                      "python -m pipeline.validation.horizons_compare --offline --times "
                      + " ".join(t.isoformat() for t in result["times"]), "```"])
    lines.extend(["", "| Site ID | Name | Latitude (deg) | East longitude (deg) | Kind | Verified | Source |",
                  "|---|---|---|---|---|---|---|"])
    for site in result["sites"]:
        lines.append("| " + " | ".join(cell(site[k]) for k in
                     ("id", "name", "lat_deg", "lon_deg_east", "coord_kind", "verified", "coord_source")) + " |")
    lines.extend(["", "## Comparisons (derived from NASA data)", "",
                  "| Site | UTC | Body | Quantity | Unit | SPICE | Horizons | Difference | Investigation |",
                  "|---|---|---|---|---|---|---|---|---|"])
    for r in rows:
        values = [r["site_id"], r["utc"], r["body"], r["quantity"], r["unit"], f"{r['spice']:.9f}",
                  f"{r['horizons']:.9f}", f"{r['difference']:+.9f}", "REQUIRED" if r["investigate"] else ""]
        lines.append("| " + " | ".join(map(cell, values)) + " |")
    lines.extend(["", "## Discrepancies and completeness", ""])
    if result["errors"] or not complete(result):
        lines.append("**Scientific validation is incomplete. Missing comparisons have not passed.**")
        lines.extend("- " + cell(error) for error in result["errors"])
    for r in flagged:
        lines.append(f"- {r['site_id']}, {r['utc']}, {r['body']} {r['quantity']}: {r['difference']:+.9f} deg. "
                     "Cause unresolved: investigate inputs, frames and model differences; no correction or tuning applied.")
    if rows:
        for quantity, unit, _ in QUANTITIES:
            differences = [abs(r["difference"]) for r in rows if r["quantity"] == quantity]
            if differences:
                lines.append(f"- Largest recorded absolute {quantity} difference: {max(differences):.9f} {unit}.")
    lines.extend(["", "## Provenance", "", "Kernel inputs (NASA data):"])
    for kernel in result["kernels"]:
        lines.append(f"- `{kernel['name']}`: {kernel['bytes']} bytes; SHA-256 `{kernel['sha256']}`.")
    for response in result["responses"]:
        lines.extend(["", f"### {response['site_id']} / {response['body']}", "",
                      f"Cache: `pipeline/reports/horizons_raw/{response['cache']}`; SHA-256 `{response['sha256']}`.",
                      f"Source: {hz.API_URL} (validation only; NASA data).", "", "```json",
                      json.dumps(response["params"], sort_keys=True, indent=2), "```", ""])
        lines.extend(f"- {key}: {value}" for key, value in response["headers"].items())
    lines.extend(["", "## Limits", "",
                  "- This checks celestial geometry at two instants per site, not terrain shadows, illumination intervals, "
                  "power production, a communications link or landing safety.",
                  "- T1.2 observed Horizons DE441 versus local de440s.bsp. The raw target headers above identify each reply's source. "
                  "Ephemeris-model differences and Horizons light deflection versus SPICE LT+S are not isolated here; "
                  "they must not be asserted as a measured explanation for an unexplained discrepancy.",
                  "- A COMPLETE geometry comparison does not verify the catalogue coordinates or the assumed physical observer altitude.",
                  "- Skipped kernel tests and synthetic offline test fixtures are not evidence of a real five-site validation.", ""])
    return "\n".join(lines)


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--catalogue", type=pathlib.Path, default=CATALOGUE)
    parser.add_argument("--out", type=pathlib.Path, default=REPORT)
    parser.add_argument("--offline", action="store_true", help="require cached Horizons replies; never request NASA data")
    parser.add_argument("--times", nargs=2, metavar=("UTC1", "UTC2"), help="ISO timestamps with explicit timezones; defaults to T1.2")
    args = parser.parse_args(argv)
    try:
        times = normalize_times([dt.datetime.fromisoformat(t) for t in args.times]) if args.times else None
        result = run(args.catalogue, times, offline=args.offline)
        text = render_report(result)
        code = 2 if not complete(result) else (1 if any(r["investigate"] for r in result["comparisons"]) else 0)
    except (OSError, ValueError, RuntimeError, ImportError) as exc:
        text = ("# Horizons validation harness (T1.9)\n\n**INCOMPLETE. Scientific validation has not passed.**\n\n"
                f"Run failed before a complete comparison: {cell(exc)}\n\n"
                "No values were fabricated. Install the existing pipeline requirements and provide the documented SPICE kernels, "
                "valid catalogue and required cached responses (or network access), then rerun.\n")
        code = 2
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(text, encoding="utf-8", newline="\n")
    print(f"Wrote {args.out}: " + {0: "complete", 1: "investigation required", 2: "INCOMPLETE"}[code])
    return code


if __name__ == "__main__":
    sys.exit(main())
