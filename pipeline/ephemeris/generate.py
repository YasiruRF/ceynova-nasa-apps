"""Generate the yearly ephemeris files data/ephemeris/<year>.bin (docs/CONTRACTS.md section 2).

    python -m pipeline.ephemeris.generate --years 2024-2034      # run from the repository root

Each sample is the Sun and Earth as seen from the Moon's centre, in MOON_ME, from one SPICE call:

    spkpos(body, et, 'MOON_ME', 'LT+S', 'MOON')

T1.2 showed that this agrees with JPL Horizons to 0.000021 degrees and that the MOON_ME orientation is applied
at the observer's time (pipeline/reports/first_result.md). SPICE is the computation source; Horizons is not used.

Sample times are exact UTC instants (Unix seconds, leap seconds ignored as in the browser's time), converted to
SPICE time one by one, so nothing assumes a straight line between UTC and SPICE time.
"""
from __future__ import annotations

import argparse
import datetime
import pathlib
import sys

import numpy as np
import spiceypy as sp

from pipeline.ephemeris import format as ef
from pipeline.kernel_check import META, repo_root_cwd

ROOT = pathlib.Path(__file__).resolve().parent.parent.parent
OUT_DIR = ROOT / "data" / "ephemeris"


def unix_to_et(t_unix: int) -> float:
    """UTC instant (Unix seconds) to SPICE ephemeris time. SPICE must be loaded."""
    # Epoch plus a timedelta: fromtimestamp() rejects times before 1970 on Windows (needed for 1969, T5.7).
    stamp = (datetime.datetime(1970, 1, 1, tzinfo=ef.UTC) + datetime.timedelta(seconds=int(t_unix))).strftime("%Y-%m-%dT%H:%M:%S")
    return sp.str2et(stamp)


def vectors_moon_me(et: float) -> tuple[np.ndarray, np.ndarray]:
    """Moon centre to Sun and to Earth, km, MOON_ME, LT+S. SPICE must be loaded."""
    sun, _ = sp.spkpos("SUN", et, ef.FRAME, ef.ABERRATION, "MOON")
    earth, _ = sp.spkpos("EARTH", et, ef.FRAME, ef.ABERRATION, "MOON")
    return np.asarray(sun, dtype=np.float64), np.asarray(earth, dtype=np.float64)


def compute_samples(unix_seconds: np.ndarray) -> np.ndarray:
    """Float64 array [n][7] in the order of ef.FIELDS. SPICE must be loaded."""
    out = np.empty((len(unix_seconds), ef.N_FIELDS), dtype=np.float64)
    for i, t in enumerate(unix_seconds):
        sun, earth = vectors_moon_me(unix_to_et(t))
        dist = float(np.linalg.norm(sun))
        out[i, 0:3] = sun / dist
        out[i, 3] = dist
        out[i, 4:7] = earth
    return out


def loaded_kernel_names() -> list[str]:
    """File names of the kernels currently loaded, without the meta-kernel itself."""
    names = []
    for k in range(sp.ktotal("ALL")):
        path, kind, _src, _handle = sp.kdata(k, "ALL")
        if kind != "META":
            names.append(pathlib.Path(path).name)
    return names


def generate_year(year: int, step_s: int = ef.STEP_S_DEFAULT, out_dir: pathlib.Path = OUT_DIR) -> pathlib.Path:
    """Write one year's file. SPICE must be loaded."""
    samples = compute_samples(ef.sample_unix_seconds(year, step_s))
    header = ef.make_header(year, step_s, loaded_kernel_names(), ef.iso_utc(datetime.datetime.now(ef.UTC)))
    out_dir.mkdir(parents=True, exist_ok=True)
    path = out_dir / f"{year}.bin"
    path.write_bytes(ef.pack(header, samples))
    return path


def parse_years(text: str) -> list[int]:
    if "-" in text:
        a, b = text.split("-", 1)
        lo, hi = int(a), int(b)
    else:
        lo = hi = int(text)
    if lo > hi:
        raise ValueError("the first year must not be after the last")
    return list(range(lo, hi + 1))


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--years", required=True, help="a year or a range, for example 2024-2034")
    ap.add_argument("--step", type=int, default=ef.STEP_S_DEFAULT, help="sample step in seconds (default 1800)")
    ap.add_argument("--out", type=pathlib.Path, default=OUT_DIR, help="output folder (default data/ephemeris)")
    a = ap.parse_args(argv)
    years = parse_years(a.years)
    with repo_root_cwd():
        sp.kclear()
        sp.furnsh(META)
        try:
            for y in years:
                path = generate_year(y, a.step, a.out)
                print(f"{y}: {path.stat().st_size:,} bytes -> {path}")
        finally:
            sp.kclear()
    return 0


if __name__ == "__main__":
    sys.exit(main())
