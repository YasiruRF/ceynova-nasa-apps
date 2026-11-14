"""Quality gate for the ephemeris files (docs/CONTRACTS.md section 2, T1.3).

    python -m pipeline.ephemeris.check --years 2024-2034        # writes pipeline/reports/ephemeris_check.md

Two questions, answered against direct SPICE:

1. Do the stored samples match SPICE at the sample times? (float32 storage error)
2. How far off is the browser's Catmull-Rom interpolation between samples, as an error in elevation at a set
   of check sites? The contract's gate is 0.01 degrees; if it fails the step must drop to 600 s.

The check sites are the coordinates already written in docs/Part02_Sites.md. data/sites.json (T1.4) does not exist
yet. Chang'e-4 is left out because its coordinates are unverified.
"""
from __future__ import annotations

import argparse
import datetime
import pathlib
import sys

import numpy as np
import spiceypy as sp

from pipeline import geometry as geo
from pipeline.ephemeris import format as ef
from pipeline.ephemeris import generate as gen
from pipeline.kernel_check import META, repo_root_cwd

ROOT = pathlib.Path(__file__).resolve().parent.parent.parent
REPORT_PATH = ROOT / "pipeline" / "reports" / "ephemeris_check.md"
GATE_DEG = 0.01

# (latitude, east longitude, height in metres, where the number comes from)
CHECK_SITES: dict[str, tuple[float, float, float, str]] = {
    "Apollo 11": (0.67416, 23.47314, 0.0, "NSSDC, Part02"),
    "Apollo 15": (26.13239, 3.63330, 0.0, "NSSDC, Part02"),
    "Apollo 17": (20.1911, 30.7723, 0.0, "NSSDC, Part02"),
    "IM-1 Odysseus": (-80.13, 1.44, 0.0, "LROC/NASA touchdown, Part02"),
    "IM-2 target": (-84.78, 29.13, 0.0, "LROC target, Part02"),
    "Blue Ghost 1 target": (18.56, 61.81, 0.0, "LROC target, Part02"),
    "Site04 rim point": (-89.77978, -156.36202, 1737.7, "T1.2, pipeline/reports/first_result.md"),
}


# --------------------------------------------------------------------------- pure helpers
def elevation_deg(r_body_km: np.ndarray, lat: float, lon: float, h_m: float = 0.0) -> np.ndarray:
    """Elevation of bodies at r_body_km [n][3] (Moon centre, MOON_ME) as seen from a site (CONTRACTS section 1)."""
    f = geo.site_frame(lat, lon)
    v = np.asarray(r_body_km, dtype=np.float64) - geo.site_position_km(lat, lon, h_m)
    return np.degrees(np.arcsin((v @ f["up"]) / np.linalg.norm(v, axis=1)))


def interpolate_between_samples(samples: np.ndarray, u: float) -> np.ndarray:
    """Catmull-Rom at fraction u between sample i and i+1, for every i that has i-1 and i+2.

    Returns [n-3][7]: row k lies between samples k+1 and k+2. The Sun unit vector is re-normalised.
    """
    s = np.asarray(samples, dtype=np.float64)
    v = ef.catmull_rom(s[:-3], s[1:-2], s[2:-1], s[3:], u)
    v[:, 0:3] /= np.linalg.norm(v[:, 0:3], axis=1, keepdims=True)
    return v


def body_vectors(channels: np.ndarray) -> dict[str, np.ndarray]:
    """Moon-centre vectors [n][3] for the Sun and Earth from stored channels [n][7]."""
    return {"sun": channels[:, 0:3] * channels[:, 3:4], "earth": channels[:, 4:7]}


def angle_between_deg(a: np.ndarray, b: np.ndarray) -> np.ndarray:
    ua = a / np.linalg.norm(a, axis=1, keepdims=True)
    ub = b / np.linalg.norm(b, axis=1, keepdims=True)
    return np.degrees(np.arccos(np.clip((ua * ub).sum(axis=1), -1.0, 1.0)))


# --------------------------------------------------------------------------- SPICE part
def _direct_vectors_at(unix_times: np.ndarray) -> dict[str, np.ndarray]:
    """Direct SPICE vectors at (possibly fractional) Unix times. SPICE must be loaded."""
    sun, earth = [], []
    for t in unix_times:
        whole = np.floor(t)
        et = gen.unix_to_et(int(whole)) + float(t - whole)
        s_, e_ = gen.vectors_moon_me(et)
        sun.append(s_)
        earth.append(e_)
    return {"sun": np.array(sun), "earth": np.array(earth)}


def check_year(path: pathlib.Path, offsets: tuple[float, ...] = (0.5,), thin_offsets: tuple[float, ...] = (0.25, 0.75), thin_stride: int = 5) -> dict:
    """Compare one file with direct SPICE. SPICE must be loaded."""
    header, stored = ef.unpack(path.read_bytes())
    step = header["step_s"]
    times = ef.sample_unix_seconds(header["year"], step)
    if len(times) != header["count"]:
        raise ValueError("header count does not match the year window")

    # 1. stored samples against direct SPICE at the sample times
    direct = gen.compute_samples(times)
    sv, dv = body_vectors(stored.astype(np.float64)), body_vectors(direct)
    at_samples = {b: float(angle_between_deg(sv[b], dv[b]).max()) for b in sv}

    # 2. interpolation between samples against direct SPICE
    worst = {site: {"sun": 0.0, "earth": 0.0} for site in CHECK_SITES}
    plan = [(u, 1) for u in offsets] + [(u, thin_stride) for u in thin_offsets]
    n_eval = 0
    for u, stride in plan:
        idx = np.arange(0, len(stored) - 3, stride)
        interp_v = body_vectors(interpolate_between_samples(stored, u)[idx])
        direct_v = _direct_vectors_at(times[idx + 1] + u * step)  # row k lies between samples k+1 and k+2
        n_eval += len(idx)
        for site, (lat, lon, h, _src) in CHECK_SITES.items():
            for body in ("sun", "earth"):
                err = float(np.abs(elevation_deg(interp_v[body], lat, lon, h) - elevation_deg(direct_v[body], lat, lon, h)).max())
                worst[site][body] = max(worst[site][body], err)
    return {"year": header["year"], "count": header["count"], "bytes": path.stat().st_size, "step_s": step,
            "at_samples_deg": at_samples, "worst": worst, "intervals_checked": n_eval}


def worst_error(results: list[dict]) -> float:
    return max(r["worst"][s][b] for r in results for s in CHECK_SITES for b in ("sun", "earth"))


# --------------------------------------------------------------------------- report
def render_report(results: list[dict], generated_utc: str) -> str:
    worst_all = worst_error(results)
    step = results[0]["step_s"]
    ok = worst_all < GATE_DEG
    L: list[str] = []
    add = L.append
    add("# Ephemeris check (T1.3)")
    add("")
    add(f"Generated {generated_utc} by `python -m pipeline.ephemeris.check`. Do not edit by hand; rerun the script.")
    add("")
    add(f"**Gate: {'PASSED' if ok else 'FAILED'}.** Worst elevation error from interpolation between samples, over every year, check site and body: **{worst_all:.2e} degrees** (gate {GATE_DEG} degrees). Step: **{step} s**."
        + ("" if ok else " The contract says to switch to a 600 s step."))
    add("")
    add("What was compared, against direct SPICE `spkpos(body, et, 'MOON_ME', 'LT+S', 'MOON')`:")
    add("")
    add("1. The stored float32 samples, at the sample times.")
    add(f"2. The browser's Catmull-Rom interpolation (CONTRACTS section 2) at the middle of every interval (offset 0.5), and at offsets 0.25 and 0.75 for every 5th interval. {sum(r['intervals_checked'] for r in results):,} interval evaluations in all.")
    add("")
    add("Errors are in **elevation**, the quantity the contract names, for the Sun and the Earth at these sites. Coordinates are those already written in `docs/Part02_Sites.md`; `data/sites.json` (T1.4) does not exist yet, and Chang'e-4 is left out because its coordinates are unverified.")
    add("")
    add("| Check site | Latitude | East longitude | Source |")
    add("|---|---|---|---|")
    for name, (lat, lon, _h, src) in CHECK_SITES.items():
        add(f"| {name} | {lat} | {lon} | {src} |")
    add("")
    add("## Files")
    add("")
    add("| Year | Samples | Bytes | Stored vs SPICE at samples: Sun direction (deg) | Earth direction (deg) | Worst interpolation error, elevation (deg) |")
    add("|---|---|---|---|---|---|")
    for r in results:
        w = max(r["worst"][s][b] for s in CHECK_SITES for b in ("sun", "earth"))
        add(f"| {r['year']} | {r['count']:,} | {r['bytes']:,} | {r['at_samples_deg']['sun']:.1e} | {r['at_samples_deg']['earth']:.1e} | {w:.2e} |")
    add("")
    total = sum(r["bytes"] for r in results)
    add(f"Total for {len(results)} files: {total:,} bytes ({total / 1e6:.1f} MB).")
    add("")
    add("## Worst interpolation error by site (elevation, degrees, over all years)")
    add("")
    add("| Site | Sun | Earth |")
    add("|---|---|---|")
    for s in CHECK_SITES:
        add(f"| {s} | {max(r['worst'][s]['sun'] for r in results):.2e} | {max(r['worst'][s]['earth'] for r in results):.2e} |")
    add("")
    add("## Notes")
    add("")
    add("- The Sun unit vector is re-normalised after interpolation, as the contract requires. Distances and Earth vectors are interpolated directly.")
    add("- Elevations here use the site frame of `CONTRACTS` section 1 with a flat horizon; no terrain is involved.")
    add("- This tests interpolation inside each file. Interpolation across a year boundary uses the two padding samples each file carries, and is exercised by the golden fixture and by T2.1.")
    add("")
    return "\n".join(L)


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--years", required=True)
    ap.add_argument("--dir", type=pathlib.Path, default=gen.OUT_DIR)
    ap.add_argument("--report", type=pathlib.Path, default=REPORT_PATH)
    a = ap.parse_args(argv)
    results = []
    with repo_root_cwd():
        sp.kclear()
        sp.furnsh(META)
        try:
            for y in gen.parse_years(a.years):
                results.append(check_year(a.dir / f"{y}.bin"))
                print(f"{y}: worst interpolation error {worst_error(results[-1:]):.2e} deg", flush=True)
        finally:
            sp.kclear()
    text = render_report(results, datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"))
    a.report.parent.mkdir(parents=True, exist_ok=True)
    a.report.write_text(text, encoding="utf-8", newline="\n")
    worst = worst_error(results)
    print(f"Wrote {a.report}: worst {worst:.2e} deg, gate {'passed' if worst < GATE_DEG else 'FAILED'}")
    return 0 if worst < GATE_DEG else 1


if __name__ == "__main__":
    sys.exit(main())
