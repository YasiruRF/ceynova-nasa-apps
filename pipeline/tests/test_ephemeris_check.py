"""Tests for the pure parts of pipeline/ephemeris/check.py on made-up data (run in CI)."""
import numpy as np
import pytest

from pipeline import geometry as geo
from pipeline.ephemeris import check as ck


def test_elevation_of_a_body_straight_overhead_is_90():
    r = np.array([[geo.MOON_RADIUS_KM + 1000.0, 0.0, 0.0]])
    assert ck.elevation_deg(r, 0.0, 0.0)[0] == pytest.approx(90.0)


def test_elevation_of_a_body_on_the_horizon_is_zero():
    r = np.array([[geo.MOON_RADIUS_KM, 0.0, 5000.0]])  # level with the site, due north
    assert ck.elevation_deg(r, 0.0, 0.0)[0] == pytest.approx(0.0, abs=1e-9)


def test_elevation_uses_the_site_height():
    r = np.array([[geo.MOON_RADIUS_KM + 1.0, 0.0, 5000.0]])  # 1 km above the sphere, 5000 km north
    on_the_sphere = ck.elevation_deg(r, 0.0, 0.0, 0.0)[0]
    one_km_up = ck.elevation_deg(r, 0.0, 0.0, 1000.0)[0]
    assert on_the_sphere == pytest.approx(np.degrees(np.arcsin(1.0 / 5000.0)))  # the body is 1 km above the site
    assert one_km_up == pytest.approx(0.0, abs=1e-9)  # a site 1 km up is level with the body


def test_interpolating_linear_data_gives_the_midpoint():
    n = 12
    s = np.zeros((n, 7))
    s[:, 0] = 1.0
    s[:, 3] = 1.5e8 + 10.0 * np.arange(n)
    s[:, 4] = 3.8e5 + 100.0 * np.arange(n)
    mid = ck.interpolate_between_samples(s, 0.5)
    assert mid.shape == (n - 3, 7)
    assert mid[0, 3] == pytest.approx(0.5 * (s[1, 3] + s[2, 3]))  # row 0 lies between samples 1 and 2
    assert mid[4, 4] == pytest.approx(0.5 * (s[5, 4] + s[6, 4]))


def test_interpolated_sun_vector_stays_a_unit_vector():
    rng = np.random.default_rng(3)
    s = rng.normal(size=(10, 7))
    s[:, 0:3] /= np.linalg.norm(s[:, 0:3], axis=1, keepdims=True)
    mid = ck.interpolate_between_samples(s, 0.3)
    assert np.allclose(np.linalg.norm(mid[:, 0:3], axis=1), 1.0)


def test_body_vectors_scale_the_sun_unit_by_its_distance():
    ch = np.array([[0.0, 0.0, 1.0, 2.0e8, 1.0, 2.0, 3.0]])
    v = ck.body_vectors(ch)
    assert np.allclose(v["sun"], [[0.0, 0.0, 2.0e8]])
    assert np.allclose(v["earth"], [[1.0, 2.0, 3.0]])


def test_angle_between_known_directions():
    a = np.array([[1.0, 0.0, 0.0], [1.0, 0.0, 0.0]])
    b = np.array([[0.0, 1.0, 0.0], [2.0, 0.0, 0.0]])
    assert np.allclose(ck.angle_between_deg(a, b), [90.0, 0.0], atol=1e-6)


def _fake_result(year, err, step=1800):
    worst = {s: {"sun": err, "earth": err / 2} for s in ck.CHECK_SITES}
    return {"year": year, "count": 17525, "bytes": 491084, "step_s": step,
            "at_samples_deg": {"sun": 2.6e-6, "earth": 1.5e-6}, "worst": worst, "intervals_checked": 24532}


def test_worst_error_takes_the_largest_over_everything():
    assert ck.worst_error([_fake_result(2025, 1e-6), _fake_result(2026, 3e-6)]) == pytest.approx(3e-6)


def test_report_says_passed_under_the_gate():
    text = ck.render_report([_fake_result(2025, 2e-6)], "2026-01-01T00:00:00Z")
    assert "**Gate: PASSED.**" in text
    assert "2025 | 17,525" in text


def test_report_says_failed_over_the_gate_and_names_the_fallback():
    text = ck.render_report([_fake_result(2025, 0.02)], "2026-01-01T00:00:00Z")
    assert "**Gate: FAILED.**" in text
    assert "600 s" in text


def test_every_check_site_has_a_source_and_unverified_chang_e_is_excluded():
    assert all(src for *_rest, src in ck.CHECK_SITES.values())
    assert not any("chang" in name.lower() for name in ck.CHECK_SITES)
