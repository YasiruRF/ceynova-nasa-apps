"""Tests on the committed ephemeris files and the golden fixture (T1.3).

Most of these read data/ephemeris/*.bin and tests/fixtures/ephemeris_golden.json, which are committed, so they run
in CI without SPICE kernels. The last group needs the kernels and skips itself when they are absent.
"""
import datetime
import json
import pathlib
import random

import numpy as np
import pytest

from pipeline import geometry as geo
from pipeline.ephemeris import format as ef
from pipeline.ephemeris import generate as gen
from pipeline.ephemeris import golden as gd

ROOT = pathlib.Path(__file__).resolve().parent.parent.parent
EPH_DIR = ROOT / "data" / "ephemeris"
# T1.3 generated 2024-2034; T5.7 added the Apollo era, 2019 (Chang'e-4) and 2035-2040.
YEARS = [*range(1969, 1973), 2019, *range(2024, 2041)]
FIXTURE = ROOT / "tests" / "fixtures" / "ephemeris_golden.json"
KERNELS_PRESENT = all((ROOT / "data" / "kernels" / n).exists() for n in ("de440s.bsp", "moon_pa_de440_200625.bpc", "naif0012.tls"))
needs_kernels = pytest.mark.skipif(not KERNELS_PRESENT, reason="SPICE kernels not downloaded (docs/Prerequisites.md)")

pytestmark = pytest.mark.skipif(not EPH_DIR.exists(), reason="data/ephemeris not generated")


@pytest.fixture(scope="module")
def files():
    return {y: ef.unpack((EPH_DIR / f"{y}.bin").read_bytes()) for y in YEARS}


@pytest.fixture(scope="module")
def golden():
    return json.loads(FIXTURE.read_text(encoding="utf-8"))


# ------------------------------------------------------------------ the files
def test_every_generated_year_exists():
    assert [p.name for p in sorted(EPH_DIR.glob("*.bin"))] == [f"{y}.bin" for y in YEARS]


def test_headers_follow_the_contract(files):
    for y, (h, s) in files.items():
        assert h["year"] == y and h["format"] == 1 and h["frame"] == "MOON_ME" and h["aberration"] == "LT+S"
        assert h["step_s"] == 1800
        days = 366 if y % 4 == 0 else 365
        assert h["count"] == days * 48 + 5 and s.shape == (h["count"], 7)
        assert h["start_utc"] == f"{y - 1}-12-31T23:00:00Z"
        assert h["fields"] == ef.FIELDS


def test_headers_name_the_six_kernels(files):
    h, _ = files[2026]
    assert sorted(h["kernels"]) == sorted(["naif0012.tls", "pck00011.tpc", "moon_de440_250416.tf", "moon_assoc_me.tf", "moon_pa_de440_200625.bpc", "de440s.bsp"])


def test_the_float32_array_starts_on_a_four_byte_boundary():
    for y in YEARS:
        data = (EPH_DIR / f"{y}.bin").read_bytes()
        n = int.from_bytes(data[:4], "little")
        assert (4 + n) % 4 == 0


def test_every_file_is_under_the_repository_size_limit():
    assert max(p.stat().st_size for p in EPH_DIR.glob("*.bin")) < 5 * 1024 * 1024


def test_values_are_physically_plausible(files):
    for y, (h, s) in files.items():
        s = s.astype(np.float64)
        assert np.isfinite(s).all()
        assert np.abs(np.linalg.norm(s[:, 0:3], axis=1) - 1.0).max() < 1e-6, f"{y}: Sun vector is not a unit vector"
        assert 1.46e8 < s[:, 3].min() and s[:, 3].max() < 1.53e8, f"{y}: Sun distance out of range"
        earth = np.linalg.norm(s[:, 4:7], axis=1)
        assert 3.50e5 < earth.min() and earth.max() < 4.10e5, f"{y}: Earth distance out of range"


def test_no_jumps_between_neighbouring_samples(files):
    for y, (h, s) in files.items():
        s = s.astype(np.float64)
        sun_turn = np.degrees(np.arccos(np.clip((s[1:, 0:3] * s[:-1, 0:3]).sum(axis=1), -1, 1)))
        assert sun_turn.max() < 0.5, f"{y}: Sun direction jumps by {sun_turn.max():.3f} degrees in 30 minutes"
        assert np.linalg.norm(np.diff(s[:, 4:7], axis=0), axis=1).max() < 5000.0, f"{y}: Earth vector jumps"


def test_neighbouring_years_share_their_padding_samples_exactly(files):
    for y in YEARS[:-1]:
        if y + 1 not in files:
            continue  # the generated years are not one continuous run
        _, a = files[y]
        _, b = files[y + 1]
        # the last five samples of year y are the instants Dec 31 23:00 .. Jan 1 01:00; they are the first five of y+1
        assert np.array_equal(a[-5:], b[:5]), f"{y} and {y + 1} disagree on their shared samples"


# ------------------------------------------------------------------ the golden fixture
def test_golden_has_twenty_sorted_grid_epochs(golden):
    t = [e["t_ms"] // 1000 for e in golden["epochs"]]
    assert len(t) == 20 and t == sorted(t) and len(set(t)) == 20
    assert all(x % 1800 == 0 for x in t)
    assert all(e["t_ms"] % 1000 == 0 for e in golden["epochs"])


def test_golden_epochs_cover_the_boundaries_and_the_range(golden):
    utc = [e["utc"] for e in golden["epochs"]]
    for must in ("2025-01-01T00:00:00Z", "2026-01-01T00:00:00Z", "2028-02-29T12:00:00Z", "2024-12-31T23:30:00Z"):
        assert must in utc
    assert utc[0] >= "2024-01-01" and utc[-1] < "2035-01-01"


def test_golden_has_three_sites_with_sun_and_earth_each(golden):
    assert set(golden["sites"]) == {"site04_rim_point", "apollo11", "im1_odysseus"}
    for e in golden["epochs"]:
        for sid in golden["sites"]:
            for body in ("sun", "earth"):
                assert set(e["sites"][sid][body]) == {"az_deg", "el_deg", "dist_km", "angrad_deg"}


def test_golden_angles_are_recomputed_exactly_from_the_golden_vectors(golden):
    for e in golden["epochs"]:
        sun = np.array(e["sun_unit"]) * e["sun_dist_km"]
        earth = np.array(e["earth_km"])
        for sid, site in golden["sites"].items():
            for body, vec, radius in (("sun", sun, geo.SUN_RADIUS_KM), ("earth", earth, 6371.0)):
                s = geo.sky_of(vec, site["lat_deg"], site["lon_deg_east"], site["height_m"], radius)
                for k in ("az_deg", "el_deg", "dist_km", "angrad_deg"):
                    assert s[k] == pytest.approx(e["sites"][sid][body][k], rel=1e-12, abs=1e-12)


def test_golden_matches_the_stored_samples_to_float32_precision(golden, files):
    """Reads the committed file back and compares it with the SPICE values in the fixture, at the sample times."""
    for e in golden["epochs"]:
        t = e["t_ms"] // 1000
        year = datetime.datetime.fromtimestamp(t, ef.UTC).year
        h, s = files[year]
        start = datetime.datetime.fromisoformat(h["start_utc"].replace("Z", "+00:00")).timestamp()
        i = int((t - start) // h["step_s"])
        assert start + i * h["step_s"] == t
        row = s[i].astype(np.float64)
        assert np.linalg.norm(row[0:3] - np.array(e["sun_unit"])) < 1e-6
        assert abs(row[3] - e["sun_dist_km"]) < 20.0  # float32 spacing at 1.5e8 km is about 16 km
        assert np.linalg.norm(row[4:7] - np.array(e["earth_km"])) < 0.1  # float32 spacing at 4e5 km is about 0.03 km


def test_sampling_at_a_sample_time_returns_the_golden_values(golden, files):
    for e in golden["epochs"]:
        t = e["t_ms"] // 1000
        year = datetime.datetime.fromtimestamp(t, ef.UTC).year
        h, s = files[year]
        got = ef.sample_at(h, s, float(t))
        assert np.linalg.norm(got["sun_unit"] - np.array(e["sun_unit"])) < 1e-6
        assert np.linalg.norm(got["earth_km"] - np.array(e["earth_km"])) < 0.1


def test_a_boundary_epoch_is_identical_in_both_neighbouring_files(golden, files):
    t = int(datetime.datetime(2025, 1, 1, tzinfo=ef.UTC).timestamp())
    rows = []
    for y in (2024, 2025):
        h, s = files[y]
        start = datetime.datetime.fromisoformat(h["start_utc"].replace("Z", "+00:00")).timestamp()
        rows.append(s[int((t - start) // 1800)])
    assert np.array_equal(rows[0], rows[1])


# ------------------------------------------------------------------ pure helpers (no data needed)
def test_parse_years():
    assert gen.parse_years("2024-2026") == [2024, 2025, 2026]
    assert gen.parse_years("2030") == [2030]
    with pytest.raises(ValueError):
        gen.parse_years("2030-2024")


def test_epoch_choice_is_repeatable_and_on_the_grid():
    a, b = gd.pick_epochs(), gd.pick_epochs()
    assert a == b and len(a) == 20 and all(t % 1800 == 0 for t in a)
    assert gd.pick_epochs(seed=1) != a  # the seed matters


# ------------------------------------------------------------------ needs SPICE (skipped in CI)
@needs_kernels
def test_generator_reproduces_the_committed_samples_exactly(tmp_path):
    import spiceypy as sp

    from pipeline.kernel_check import META, repo_root_cwd

    with repo_root_cwd():
        sp.kclear()
        sp.furnsh(META)
        try:
            path = gen.generate_year(2026, out_dir=tmp_path)
        finally:
            sp.kclear()
    h_new, s_new = ef.unpack(path.read_bytes())
    h_old, s_old = ef.unpack((EPH_DIR / "2026.bin").read_bytes())
    assert np.array_equal(s_new, s_old)
    assert {k: v for k, v in h_new.items() if k != "generated_utc"} == {k: v for k, v in h_old.items() if k != "generated_utc"}


@needs_kernels
def test_stored_samples_match_direct_spice_at_sample_times():
    import spiceypy as sp

    from pipeline.kernel_check import META, repo_root_cwd

    h, s = ef.unpack((EPH_DIR / "2030.bin").read_bytes())
    times = ef.sample_unix_seconds(2030)
    picks = random.Random(7).sample(range(len(times)), 40)
    with repo_root_cwd():
        sp.kclear()
        sp.furnsh(META)
        try:
            for i in picks:
                sun, earth = gen.vectors_moon_me(gen.unix_to_et(int(times[i])))
                row = s[i].astype(np.float64)
                assert np.linalg.norm(row[4:7] - earth) < 0.1
                assert np.linalg.norm(row[0:3] - sun / np.linalg.norm(sun)) < 1e-6
        finally:
            sp.kclear()
