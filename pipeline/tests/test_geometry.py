"""Tests for pipeline/geometry.py on small made-up data (run in CI)."""
import math

import numpy as np
import pytest

from pipeline import geometry as g


def test_site_frame_is_orthonormal_and_right_handed():
    f = g.site_frame(-89.0, 129.0)
    for v in f.values():
        assert np.linalg.norm(v) == pytest.approx(1.0)
    assert np.dot(f["up"], f["east"]) == pytest.approx(0.0, abs=1e-12)
    assert np.dot(f["up"], f["north"]) == pytest.approx(0.0, abs=1e-12)
    # east x north = up
    assert np.allclose(np.cross(f["east"], f["north"]), f["up"])


def test_site_frame_at_lat0_lon0():
    f = g.site_frame(0.0, 0.0)
    assert np.allclose(f["up"], [1, 0, 0])
    assert np.allclose(f["east"], [0, 1, 0])
    assert np.allclose(f["north"], [0, 0, 1])


def test_body_straight_overhead_has_elevation_90():
    r = np.array([g.MOON_RADIUS_KM + 1000.0, 0.0, 0.0])
    s = g.sky_of(r, 0.0, 0.0, 0.0, 1.0)
    assert s["el_deg"] == pytest.approx(90.0)
    assert s["dist_km"] == pytest.approx(1000.0)


@pytest.mark.parametrize("direction, az", [([0, 0, 1], 0.0), ([0, 1, 0], 90.0), ([0, 0, -1], 180.0), ([0, -1, 0], 270.0)])
def test_compass_directions_at_lat0_lon0(direction, az):
    # a body far away and level with the site, in the tangent plane, along each compass direction
    r = np.array([g.MOON_RADIUS_KM, 0.0, 0.0]) + 5000.0 * np.array(direction, dtype=float)
    s = g.sky_of(r, 0.0, 0.0, 0.0, 1.0)
    assert s["az_deg"] == pytest.approx(az)
    assert s["el_deg"] == pytest.approx(0.0, abs=1e-9)


def test_parallax_is_the_site_subtraction():
    # A body 400,000 km along +X from the Moon's centre. From a site on the +Y limb it is about 90 degrees
    # of arc away, so it sits near the horizon, not near the zenith as seen from the centre.
    r = np.array([400_000.0, 0.0, 0.0])
    s = g.sky_of(r, 0.0, 90.0, 0.0, g.EARTH_RADIUS_KM)
    assert abs(s["el_deg"]) < 0.5
    assert s["dist_km"] == pytest.approx(math.hypot(400_000.0, g.MOON_RADIUS_KM), rel=1e-9)


def test_angular_radius_of_a_disk():
    r = np.array([g.MOON_RADIUS_KM + 400_000.0, 0.0, 0.0])
    s = g.sky_of(r, 0.0, 0.0, 0.0, 1737.4)
    assert s["angrad_deg"] == pytest.approx(math.degrees(math.asin(1737.4 / 400_000.0)))


def test_observer_height_raises_the_site():
    r = np.array([g.MOON_RADIUS_KM + 10.0, 0.0, 0.0])
    s = g.sky_of(r, 0.0, 0.0, 2.0, 1.0)  # observer 2 m up
    assert s["dist_km"] == pytest.approx(10.0 - 0.002)


def test_sun_radius_matches_the_kernel_value():
    assert g.SUN_RADIUS_KM == 695_700.0
