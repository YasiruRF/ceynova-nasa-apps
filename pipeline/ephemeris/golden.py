"""Golden fixture tests/fixtures/ephemeris_golden.json (T1.3), for the TypeScript tests in T2.1 and T2.2.

    python -m pipeline.ephemeris.golden            # run from the repository root

20 epochs, every one exactly on the 1800 s sample grid, so ephemeris.ts must reproduce the stored sample (to
float32 precision) and geometry.ts can be tested without any interpolation error mixed in. For each epoch the
fixture holds the Sun and Earth vectors from direct SPICE (not interpolated) and, for three sites, the azimuth,
elevation, distance and angular radius from direct SPICE using CONTRACTS section 1.

Epoch choice, fixed in advance: six hand-picked epochs around year boundaries and a leap day (to test files
that share padding samples), plus fourteen drawn with a fixed seed from the whole 2024 to 2034 range.
"""
from __future__ import annotations

import datetime
import json
import pathlib
import sys

import numpy as np
import spiceypy as sp

from pipeline import geometry as geo
from pipeline.ephemeris import format as ef
from pipeline.ephemeris import generate as gen
from pipeline.kernel_check import META, repo_root_cwd

ROOT = pathlib.Path(__file__).resolve().parent.parent.parent
FIXTURE_PATH = ROOT / "tests" / "fixtures" / "ephemeris_golden.json"
SEED = 20261114
FIRST_YEAR, LAST_YEAR = 2024, 2034
EARTH_DISK_RADIUS_KM = 6371.0  # CONTRACTS section 1: mean radius, an assumption for the disk

# Coordinates already written in docs/Part02_Sites.md. data/sites.json (T1.4) does not exist yet.
SITES = {
    "site04_rim_point": {"lat_deg": -89.77978, "lon_deg_east": -156.36202, "height_m": 1737.7, "source": "T1.2, pipeline/reports/first_result.md (representative point, not a landing site)"},
    "apollo11": {"lat_deg": 0.67416, "lon_deg_east": 23.47314, "height_m": 0.0, "source": "NSSDC lunar module coordinates, docs/Part02_Sites.md"},
    "im1_odysseus": {"lat_deg": -80.13, "lon_deg_east": 1.44, "height_m": 0.0, "source": "NASA/LROC touchdown, docs/Part02_Sites.md"},
}

BOUNDARY_EPOCHS = [
    datetime.datetime(2024, 12, 31, 23, 30, tzinfo=ef.UTC),
    datetime.datetime(2025, 1, 1, 0, 0, tzinfo=ef.UTC),
    datetime.datetime(2025, 12, 31, 23, 30, tzinfo=ef.UTC),
    datetime.datetime(2026, 1, 1, 0, 0, tzinfo=ef.UTC),
    datetime.datetime(2028, 2, 29, 12, 0, tzinfo=ef.UTC),  # leap day
    datetime.datetime(2034, 1, 1, 0, 30, tzinfo=ef.UTC),
]
N_EPOCHS = 20


def pick_epochs(seed: int = SEED, n: int = N_EPOCHS) -> list[int]:
    """Unix seconds of the epochs, sorted, all on the 1800 s grid, no duplicates."""
    start = int(datetime.datetime(FIRST_YEAR, 1, 1, tzinfo=ef.UTC).timestamp())
    end = int(datetime.datetime(LAST_YEAR + 1, 1, 1, tzinfo=ef.UTC).timestamp())
    chosen = {int(t.timestamp()) for t in BOUNDARY_EPOCHS}
    rng = np.random.default_rng(seed)
    n_slots = (end - start) // ef.STEP_S_DEFAULT
    while len(chosen) < n:
        chosen.add(start + ef.STEP_S_DEFAULT * int(rng.integers(0, n_slots)))
    return sorted(chosen)


def sky_record(sun_km: np.ndarray, earth_km: np.ndarray, site: dict) -> dict:
    out = {}
    for name, vec, radius in (("sun", sun_km, geo.SUN_RADIUS_KM), ("earth", earth_km, EARTH_DISK_RADIUS_KM)):
        s = geo.sky_of(vec, site["lat_deg"], site["lon_deg_east"], site["height_m"], radius)
        out[name] = {k: s[k] for k in ("az_deg", "el_deg", "dist_km", "angrad_deg")}
    return out


def build_fixture(unix_seconds: list[int]) -> dict:
    """Needs SPICE loaded."""
    epochs = []
    for t in unix_seconds:
        sun, earth = gen.vectors_moon_me(gen.unix_to_et(t))
        dist = float(np.linalg.norm(sun))
        epochs.append({
            "utc": ef.iso_utc(datetime.datetime.fromtimestamp(t, ef.UTC)),
            "t_ms": t * 1000,
            "sun_unit": [float(x) for x in sun / dist],
            "sun_dist_km": dist,
            "earth_km": [float(x) for x in earth],
            "sites": {sid: sky_record(sun, earth, site) for sid, site in SITES.items()},
        })
    return {
        "description": "Golden values from direct SPICE for the TypeScript tests (T2.1 ephemeris, T2.2 geometry). Not interpolated.",
        "frame": ef.FRAME,
        "aberration": ef.ABERRATION,
        "spice_call": "spkpos(body, et, 'MOON_ME', 'LT+S', 'MOON')",
        "kernels": gen.loaded_kernel_names(),
        "generated_utc": ef.iso_utc(datetime.datetime.now(ef.UTC)),
        "epoch_rule": f"every epoch is on the {ef.STEP_S_DEFAULT} s grid; 6 hand-picked around year boundaries and a leap day, the rest drawn with numpy default_rng(seed={SEED})",
        "radii_km": {"sun": geo.SUN_RADIUS_KM, "earth_disk": EARTH_DISK_RADIUS_KM, "earth_disk_note": "mean radius 6371 km, an assumption (CONTRACTS section 1)", "moon_sphere": geo.MOON_RADIUS_KM},
        "units": {"angles": "degrees", "distance": "km", "azimuth": "clockwise from north, 0 to 360", "t_ms": "milliseconds since the Unix epoch, UTC"},
        "sites": SITES,
        "epochs": epochs,
    }


def main() -> int:
    with repo_root_cwd():
        sp.kclear()
        sp.furnsh(META)
        try:
            fixture = build_fixture(pick_epochs())
        finally:
            sp.kclear()
    FIXTURE_PATH.parent.mkdir(parents=True, exist_ok=True)
    FIXTURE_PATH.write_text(json.dumps(fixture, indent=1) + "\n", encoding="utf-8", newline="\n")
    print(f"Wrote {FIXTURE_PATH.relative_to(ROOT)}: {len(fixture['epochs'])} epochs, {len(SITES)} sites")
    return 0


if __name__ == "__main__":
    sys.exit(main())
