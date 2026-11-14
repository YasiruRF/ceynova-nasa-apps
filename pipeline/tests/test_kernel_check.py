"""Tests for pipeline/kernel_check.py.

The first group uses small made-up data and runs everywhere, including CI (which has no kernels).
The last group needs the real kernels in data/kernels/ and skips itself when they are absent.
"""
import pytest

from pipeline import kernel_check as kc

KERNELS_PRESENT = all((kc.KERNEL_DIR / name).exists() for name in kc.EXPECTED_KERNELS)
needs_kernels = pytest.mark.skipif(not KERNELS_PRESENT, reason="SPICE kernels not downloaded (docs/Prerequisites.md)")


# ------------------------------------------------------------------ synthetic: window logic
def test_intersect_overlapping_windows():
    assert kc.intersect_windows([(0.0, 10.0)], [(5.0, 20.0)]) == [(5.0, 10.0)]


def test_intersect_disjoint_windows_is_empty():
    assert kc.intersect_windows([(0.0, 1.0)], [(2.0, 3.0)]) == []


def test_intersect_touching_ends_is_empty():
    assert kc.intersect_windows([(0.0, 1.0)], [(1.0, 2.0)]) == []


def test_intersect_multiple_windows():
    a = [(0.0, 4.0), (6.0, 10.0)]
    b = [(3.0, 7.0)]
    assert kc.intersect_windows(a, b) == [(3.0, 4.0), (6.0, 7.0)]


def test_intersect_many_takes_the_tightest_range():
    got = kc.intersect_many([[(0.0, 100.0)], [(10.0, 90.0)], [(20.0, 200.0)]])
    assert got == [(20.0, 90.0)]


# ------------------------------------------------------------------ synthetic: report text
def _fake_results(sun_radius=695_700.0, ok=True, de440=False):
    return {
        "generated_utc": "2026-01-01T00:00:00Z",
        "toolkit": "CSPICE_TEST",
        "spiceypy": "0.0",
        "ok": ok,
        "kernels": {"a.bsp": {"expected": 10, "actual": 10}, "b.tf": {"expected": 5, "actual": None}},
        "spk": {"Sun": [("1849-12-25T23:59:19", "2150-01-21T23:58:51")]},
        "pck": {31008: [("1549-12-30T23:59:19", "2650-01-24T23:58:51")]},
        "intersection": [("1849-12-25T23:59:19", "2150-01-21T23:58:51")],
        "intersection_start_utc": "1849-12-25T23:59:19",
        "intersection_end_utc": "2150-01-21T23:58:51",
        "app_range_covered": True,
        "moon_me": {
            "frame_id": 31001, "moon_pa_id": 31000, "moon_body_fixed_frame": "MOON_ME",
            "moon_body_fixed_code": 31001, "max_orthonormality_error": 1e-16,
            "max_determinant_error": 1e-16, "n_epochs": 5,
        },
        "radii": {"sun_km": [sun_radius] * 3, "earth_km": [6378.1366, 6378.1366, 6356.7519], "moon_km": [1737.4] * 3},
        "states": [{"utc": "2026-11-14T12:00:00", "earth_km": 380_000.0, "earth_lt_s": 1.27,
                    "sun_km": 1.48e8, "earth_ok": True, "sun_ok": True}],
        "de440_full_present": de440,
    }


def test_report_states_coverage_and_result():
    text = kc.render_report(_fake_results())
    assert "**Result: PASS**" in text
    assert "1849-12-25T23:59:19 UTC to 2150-01-21T23:58:51 UTC" in text
    assert "frame id **31001**" in text


def test_report_flags_sun_radius_difference_from_contract():
    text = kc.render_report(_fake_results(sun_radius=695_700.0))
    assert "Difference from the contract" in text
    assert "695,700" in text


def test_report_has_no_difference_note_when_radius_matches():
    text = kc.render_report(_fake_results(sun_radius=696_000.0))
    assert "Difference from the contract" not in text


def test_report_says_de440_not_compared_when_absent():
    text = kc.render_report(_fake_results(de440=False))
    assert "**not compared**" in text


def test_report_shows_missing_kernel_and_fail():
    text = kc.render_report(_fake_results(ok=False))
    assert "**Result: FAIL**" in text
    assert "missing" in text


# ------------------------------------------------------------------ real kernels (skipped in CI)
@pytest.fixture(scope="module")
def real_results():
    return kc.run_checks()


@needs_kernels
def test_all_checks_pass_on_real_kernels(real_results):
    assert real_results["ok"] is True


@needs_kernels
def test_moon_me_resolves_and_is_the_moon_body_fixed_frame(real_results):
    mm = real_results["moon_me"]
    assert mm["frame_id"] == 31001
    assert mm["moon_body_fixed_frame"] == "MOON_ME"


@needs_kernels
def test_coverage_includes_the_project_range(real_results):
    assert real_results["app_range_covered"] is True
    assert real_results["intersection_start_utc"] < "1969-07-01"
    assert real_results["intersection_end_utc"] > "2100-01-01"


@needs_kernels
def test_calling_twice_does_not_leave_kernels_loaded(real_results):
    import spiceypy as sp

    assert sp.ktotal("ALL") == 0
