"""T1.1 kernel check: what the six SPICE kernels really cover, and whether MOON_ME works.

Reads the kernels in data/kernels/ through pipeline/meta.tm and writes
pipeline/reports/kernel_check.md. Nothing is edited by hand; rerun to regenerate.

    python -m pipeline.kernel_check            # run from the repository root

Frames: every vector here is in MOON_ME unless a line says otherwise
(docs/CONTRACTS.md section 1). Horizons is not used. SPICE is the computation source.
"""
from __future__ import annotations

import datetime
import os
import pathlib
import sys
from contextlib import contextmanager

import numpy as np
import spiceypy as sp
from spiceypy.utils.support_types import SPICEDOUBLE_CELL, SPICEINT_CELL

ROOT = pathlib.Path(__file__).resolve().parent.parent
META = "pipeline/meta.tm"  # relative to ROOT; see the note inside meta.tm
KERNEL_DIR = ROOT / "data" / "kernels"
REPORT_PATH = ROOT / "pipeline" / "reports" / "kernel_check.md"
DE440_FULL = KERNEL_DIR / "de440.bsp"

# docs/Prerequisites.md section 2 (sizes in bytes)
EXPECTED_KERNELS = {
    "de440s.bsp": 32_726_016,
    "moon_pa_de440_200625.bpc": 12_863_488,
    "moon_de440_250416.tf": 19_478,
    "moon_assoc_me.tf": 8_468,
    "naif0012.tls": 5_257,
    "pck00011.tpc": 131_226,
}
BODIES = {10: "Sun", 301: "Moon", 399: "Earth"}
APP_RANGE_START_UTC = "1969-07-01T00:00:00"  # docs/Part05_Time_and_Coordinates.md
# Plausibility bounds for the sanity check on computed distances (km)
EARTH_DIST_RANGE_KM = (350_000.0, 410_000.0)
SUN_DIST_RANGE_KM = (1.46e8, 1.53e8)
CONTRACT_SUN_RADIUS_KM = 696_000.0  # docs/CONTRACTS.md section 1 ("confirm against pck00011.tpc")
CONTRACT_MOON_RADIUS_KM = 1737.4

Window = tuple[float, float]


# --------------------------------------------------------------------------- pure helpers
def intersect_windows(a: list[Window], b: list[Window]) -> list[Window]:
    """Intersection of two lists of (start, end) windows. Touching ends count as no overlap."""
    out: list[Window] = []
    for s1, e1 in a:
        for s2, e2 in b:
            s, e = max(s1, s2), min(e1, e2)
            if s < e:
                out.append((s, e))
    return sorted(out)


def intersect_many(window_lists: list[list[Window]]) -> list[Window]:
    result = window_lists[0]
    for w in window_lists[1:]:
        result = intersect_windows(result, w)
    return result


def et_to_utc(et: float) -> str:
    return sp.et2utc(et, "ISOC", 0)


def windows_to_utc(windows: list[Window]) -> list[tuple[str, str]]:
    return [(et_to_utc(s), et_to_utc(e)) for s, e in windows]


# --------------------------------------------------------------------------- SPICE helpers
@contextmanager
def repo_root_cwd():
    """meta.tm uses a path relative to the repository root, so run from there."""
    old = os.getcwd()
    os.chdir(ROOT)
    try:
        yield
    finally:
        os.chdir(old)


def cell_to_windows(cell) -> list[Window]:
    return [tuple(sp.wnfetd(cell, i)) for i in range(sp.wncard(cell))]


def spk_coverage(spk_path: str, body_id: int) -> list[Window]:
    cell = SPICEDOUBLE_CELL(4000)
    sp.spkcov(spk_path, body_id, cell)
    return cell_to_windows(cell)


def pck_coverage(pck_path: str) -> dict[int, list[Window]]:
    ids = SPICEINT_CELL(1000)
    sp.pckfrm(pck_path, ids)
    out = {}
    for i in range(sp.card(ids)):
        frame_id = ids[i]
        cell = SPICEDOUBLE_CELL(4000)
        sp.pckcov(pck_path, frame_id, cell)
        out[frame_id] = cell_to_windows(cell)
    return out


def check_moon_me(et_samples: list[float]) -> dict:
    """MOON_ME resolves, is the Moon's body-fixed frame, and its rotation matrix is a proper rotation."""
    frame_id = sp.namfrm("MOON_ME")
    body_fixed_code, body_fixed_name = sp.cidfrm(301)
    worst_orth = 0.0
    worst_det = 0.0
    for et in et_samples:
        r = np.array(sp.pxform("MOON_ME", "J2000", et))
        worst_orth = max(worst_orth, float(np.abs(r @ r.T - np.eye(3)).max()))
        worst_det = max(worst_det, abs(float(np.linalg.det(r)) - 1.0))
    return {
        "frame_id": frame_id,
        "moon_pa_id": sp.namfrm("MOON_PA"),
        "moon_body_fixed_frame": body_fixed_name,
        "moon_body_fixed_code": body_fixed_code,
        "max_orthonormality_error": worst_orth,
        "max_determinant_error": worst_det,
        "n_epochs": len(et_samples),
    }


def check_radii() -> dict:
    return {
        "sun_km": [float(x) for x in sp.bodvrd("SUN", "RADII", 3)[1]],
        "earth_km": [float(x) for x in sp.bodvrd("EARTH", "RADII", 3)[1]],
        "moon_km": [float(x) for x in sp.bodvrd("MOON", "RADII", 3)[1]],
    }


def check_states(et_samples: list[float]) -> list[dict]:
    """Sun and Earth from the Moon's centre, in MOON_ME, with LT+S, at each epoch.

    This only shows that the calls work across the range and give plausible distances.
    It does NOT settle whether LT+S is right in a rotating frame; that is T1.2.
    """
    rows = []
    for et in et_samples:
        row = {"utc": et_to_utc(et)}
        for name in ("SUN", "EARTH"):
            state, light_time = sp.spkezr(name, et, "MOON_ME", "LT+S", "MOON")
            row[name.lower() + "_km"] = float(np.linalg.norm(state[:3]))
            row[name.lower() + "_lt_s"] = float(light_time)
        row["earth_ok"] = EARTH_DIST_RANGE_KM[0] <= row["earth_km"] <= EARTH_DIST_RANGE_KM[1]
        row["sun_ok"] = SUN_DIST_RANGE_KM[0] <= row["sun_km"] <= SUN_DIST_RANGE_KM[1]
        rows.append(row)
    return rows


# --------------------------------------------------------------------------- the check
def run_checks() -> dict:
    """Run every check. Needs data/kernels/. Returns a plain dict used by render_report()."""
    results: dict = {"generated_utc": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")}
    with repo_root_cwd():
        sp.kclear()
        sp.furnsh(META)
        try:
            results["toolkit"] = sp.tkvrsn("TOOLKIT")
            results["spiceypy"] = sp.__version__
            results["kernels"] = {}
            for name, expected in EXPECTED_KERNELS.items():
                path = KERNEL_DIR / name
                size = path.stat().st_size if path.exists() else None
                results["kernels"][name] = {"expected": expected, "actual": size}

            spk = (KERNEL_DIR.relative_to(ROOT) / "de440s.bsp").as_posix()
            pck = (KERNEL_DIR.relative_to(ROOT) / "moon_pa_de440_200625.bpc").as_posix()
            spk_windows = {b: spk_coverage(spk, b) for b in BODIES}
            pck_windows = pck_coverage(pck)
            # UTC strings are made here so render_report() needs no SPICE (and can be tested without kernels)
            results["spk"] = {BODIES[b]: windows_to_utc(w) for b, w in spk_windows.items()}
            results["pck"] = {f: windows_to_utc(w) for f, w in pck_windows.items()}

            every = list(spk_windows.values()) + list(pck_windows.values())
            inter = intersect_many(every)
            results["intersection"] = windows_to_utc(inter)
            if not inter:
                results["ok"] = False
                return results
            start, end = inter[0][0], inter[-1][1]
            results["intersection_start_et"], results["intersection_end_et"] = start, end
            results["intersection_start_utc"], results["intersection_end_utc"] = et_to_utc(start), et_to_utc(end)
            app_start = sp.str2et(APP_RANGE_START_UTC)
            results["app_range_covered"] = start <= app_start and app_start < end

            day = 86400.0
            et_samples = [start + day, app_start, (start + end) / 2, sp.str2et("2026-11-14T12:00:00"), end - day]
            results["moon_me"] = check_moon_me(et_samples)
            results["radii"] = check_radii()
            results["states"] = check_states(et_samples)
            results["de440_full_present"] = DE440_FULL.exists()
        finally:
            sp.kclear()
    sizes_ok = all(v["actual"] == v["expected"] for v in results["kernels"].values())
    mm = results["moon_me"]
    results["ok"] = bool(
        sizes_ok
        and results["app_range_covered"]
        and mm["frame_id"] != 0
        and mm["moon_body_fixed_frame"] == "MOON_ME"
        and mm["max_orthonormality_error"] < 1e-12
        and mm["max_determinant_error"] < 1e-12
        and all(r["earth_ok"] and r["sun_ok"] for r in results["states"])
    )
    return results


# --------------------------------------------------------------------------- report
def _win(windows: list[tuple[str, str]]) -> str:
    return "; ".join(f"{s} to {e}" for s, e in windows)


def render_report(r: dict) -> str:
    """Markdown report from the dict made by run_checks(). Pure: needs no SPICE and no kernels."""
    L: list[str] = []
    add = L.append
    add("# Kernel check (T1.1)")
    add("")
    add(f"Generated {r['generated_utc']} by `python -m pipeline.kernel_check` (SPICE toolkit {r['toolkit']}, spiceypy {r['spiceypy']}).")
    add("Do not edit by hand; rerun the script. Kernel set: `pipeline/meta.tm`. Frame: `MOON_ME`.")
    add("")
    add(f"**Result: {'PASS' if r['ok'] else 'FAIL'}**")
    add("")
    add("## 1. Coverage (the answer T1.1 asks for)")
    add("")
    add(f"**Usable time range (intersection of every kernel): {r['intersection_start_utc']} UTC to {r['intersection_end_utc']} UTC.**")
    add("")
    add("| Kernel and object | Coverage (UTC) |")
    add("|---|---|")
    for name, windows in r["spk"].items():
        add(f"| `de440s.bsp`, {name} | {_win(windows)} |")
    for frame_id, windows in r["pck"].items():
        add(f"| `moon_pa_de440_200625.bpc`, frame id {frame_id} (lunar orientation) | {_win(windows)} |")
    add("")
    add(f"- The project range starts at {APP_RANGE_START_UTC} UTC (`Part05`). Covered: **{'yes' if r['app_range_covered'] else 'NO'}**.")
    add("- The limit comes from `de440s.bsp`. The lunar orientation kernel reaches further on both sides.")
    add("- UTC before 1972 is not defined by leap seconds, so SPICE's conversion there is approximate by a few seconds (`Part05`). The coverage start in 1849 is affected; the 1969 start is affected only at the level `Part05` already states.")
    add("")
    add("## 2. MOON_ME check")
    add("")
    mm = r["moon_me"]
    add(f"- `MOON_ME` resolves to frame id **{mm['frame_id']}** (`MOON_PA` is {mm['moon_pa_id']}).")
    add(f"- The Moon's body-fixed frame (from `moon_assoc_me.tf`) is **{mm['moon_body_fixed_frame']}** (id {mm['moon_body_fixed_code']}). Expected `MOON_ME`: **{'yes' if mm['moon_body_fixed_frame'] == 'MOON_ME' else 'NO'}**.")
    add(f"- `MOON_ME` to `J2000` rotation at {mm['n_epochs']} epochs across the range: largest orthonormality error {mm['max_orthonormality_error']:.1e}, largest determinant error {mm['max_determinant_error']:.1e}. Both must be below 1e-12.")
    add("")
    add("## 3. Do Sun and Earth positions compute across the range?")
    add("")
    add("`spkezr`, target from the Moon's centre, frame `MOON_ME`, aberration `LT+S`. Distances must be plausible (Earth 350,000 to 410,000 km, Sun 1.46e8 to 1.53e8 km).")
    add("")
    add("| UTC | Earth distance (km) | Earth light time (s) | Sun distance (km) | Plausible |")
    add("|---|---|---|---|---|")
    for s in r["states"]:
        add(f"| {s['utc']} | {s['earth_km']:,.0f} | {s['earth_lt_s']:.3f} | {s['sun_km']:,.0f} | {'yes' if s['earth_ok'] and s['sun_ok'] else 'NO'} |")
    add("")
    add("This shows the calls work. It does **not** settle how `LT+S` behaves in a rotating frame. That is open and is task T1.2.")
    add("")
    add("## 4. Body radii from `pck00011.tpc`")
    add("")
    rad = r["radii"]
    add(f"- Sun: {rad['sun_km']} km. Moon: {rad['moon_km']} km. Earth: {rad['earth_km']} km (equatorial, equatorial, polar).")
    sun = rad["sun_km"][0]
    add("")
    if abs(sun - CONTRACT_SUN_RADIUS_KM) > 0.5:
        add(f"> **Difference from the contract.** `docs/CONTRACTS.md` section 1 uses a Sun radius of {CONTRACT_SUN_RADIUS_KM:,.0f} km and says to confirm it against `pck00011.tpc`. The kernel says **{sun:,.0f} km**, a difference of {CONTRACT_SUN_RADIUS_KM - sun:,.0f} km ({(CONTRACT_SUN_RADIUS_KM - sun) / sun * 100:.2f} percent). That changes the Sun's angular radius by about 0.0001 degrees at 1 AU, far below the margins. This report does not change the contract; the section 1 owner decides (CONTRIBUTING section 7).")
    else:
        add("The Sun radius matches the contract.")
    add("")
    moon = rad["moon_km"][0]
    add(f"- Moon radius {moon} km matches the contract's {CONTRACT_MOON_RADIUS_KM} km sphere: **{'yes' if abs(moon - CONTRACT_MOON_RADIUS_KM) < 1e-6 else 'NO'}**.")
    add("- The contract's Earth radius of 6371 km (mean) is an assumption for drawing the disk; the kernel gives the equatorial and polar radii above.")
    add("")
    add("## 5. Kernel files")
    add("")
    add("| File | Expected bytes | Actual bytes | Match |")
    add("|---|---|---|---|")
    for name, v in r["kernels"].items():
        actual = f"{v['actual']:,}" if v["actual"] is not None else "missing"
        add(f"| `{name}` | {v['expected']:,} | {actual} | {'yes' if v['actual'] == v['expected'] else 'NO'} |")
    add("")
    add("## 6. de440s versus de440")
    add("")
    if r["de440_full_present"]:
        add("`de440.bsp` is present but this script does not compare it yet. **Not compared.**")
    else:
        add("`de440.bsp` (114 MB) is not downloaded, so the two were **not compared**. The `de440s` substitution in `Prerequisites.md` therefore stays **unverified**. Downloading `de440.bsp` is a separate decision because of its size.")
    add("")
    return "\n".join(L)


def main() -> int:
    missing = [n for n in EXPECTED_KERNELS if not (KERNEL_DIR / n).exists()]
    if missing:
        print("Missing kernels in data/kernels/:", ", ".join(missing), "\nSee docs/Prerequisites.md section 2.")
        return 2
    results = run_checks()
    text = render_report(results)
    REPORT_PATH.parent.mkdir(parents=True, exist_ok=True)
    REPORT_PATH.write_text(text, encoding="utf-8", newline="\n")
    print(f"Wrote {REPORT_PATH.relative_to(ROOT)}: {'PASS' if results['ok'] else 'FAIL'}")
    return 0 if results["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
