"""Tests for pipeline/site_pick.py on a made-up crater (run in CI)."""
import numpy as np
import pytest

from pipeline import site_pick as sp

RES = 50.0
N = 600  # 30 km square
X0, Y0 = -15000.0, 15000.0


def make_crater(peak_xy=None, peak_m=300.0, outside_spike=None):
    """Bowl 10 km in radius centred on (0, 0): floor -2000 m, rim crest about +1000 m."""
    xs = X0 + (np.arange(N) + 0.5) * RES
    ys = Y0 - (np.arange(N) + 0.5) * RES
    gx, gy = np.meshgrid(xs, ys)
    r = np.hypot(gx, gy)
    z = np.where(r < 10000.0, -2000.0 + 3000.0 * (r / 10000.0) ** 2, 1000.0 - 0.15 * (r - 10000.0))
    if peak_xy is not None:
        z = z + peak_m * np.exp(-((gx - peak_xy[0]) ** 2 + (gy - peak_xy[1]) ** 2) / (2 * 300.0**2))
    if outside_spike is not None:
        z = z + 5000.0 * np.exp(-((gx - outside_spike[0]) ** 2 + (gy - outside_spike[1]) ** 2) / (2 * 300.0**2))
    return z


def test_box_mean_matches_a_slow_calculation():
    rng = np.random.default_rng(0)
    z = rng.normal(size=(12, 15))
    got = sp.box_mean(z, 5)
    assert got.shape == (8, 11)
    assert got[3, 4] == pytest.approx(z[3:8, 4:9].mean())


def test_box_mean_rejects_even_or_oversized_windows():
    with pytest.raises(ValueError):
        sp.box_mean(np.zeros((10, 10)), 4)
    with pytest.raises(ValueError):
        sp.box_mean(np.zeros((3, 3)), 5)


def test_floor_centre_is_found():
    z = make_crater()
    r = sp.pick_rim_point(z, X0, Y0, RES, smooth_px=3)
    assert abs(r["floor_centre_x_m"]) < 100.0
    assert abs(r["floor_centre_y_m"]) < 100.0
    assert r["floor_elev_m"] == pytest.approx(-2000.0, abs=20.0)


def test_picks_the_planted_rim_peak():
    peak = (7071.0, 7071.0)  # on the 10 km rim, toward the north-east
    z = make_crater(peak_xy=peak)
    r = sp.pick_rim_point(z, X0, Y0, RES, smooth_px=3)
    assert abs(r["x_m"] - peak[0]) < 150.0
    assert abs(r["y_m"] - peak[1]) < 150.0
    assert abs(r["distance_from_floor_centre_m"] - 10000.0) < 200.0


def test_a_taller_spike_outside_the_rim_ring_is_ignored():
    peak = (-7071.0, 7071.0)
    z = make_crater(peak_xy=peak, outside_spike=(0.0, -13500.0))  # 13.5 km out, beyond the 12 km ring
    r = sp.pick_rim_point(z, X0, Y0, RES, smooth_px=3)
    assert abs(r["x_m"] - peak[0]) < 150.0 and abs(r["y_m"] - peak[1]) < 150.0


def test_a_tall_spike_inside_the_edge_margin_is_ignored():
    peak = (0.0, -10000.0)
    # a spike 200 m from the tile edge; with a 2000 m margin its tail cannot reach the allowed zone
    spike = (0.0, -(abs(Y0) - 200.0))
    z = make_crater(peak_xy=peak, outside_spike=spike)
    r = sp.pick_rim_point(z, X0, Y0, RES, smooth_px=3, rim_max_m=14800.0, edge_margin_m=2000.0)
    assert abs(r["y_m"] - peak[1]) < 300.0


def test_same_input_gives_the_same_point():
    z = make_crater(peak_xy=(5000.0, -8000.0))
    a = sp.pick_rim_point(z, X0, Y0, RES, smooth_px=3)
    b = sp.pick_rim_point(z, X0, Y0, RES, smooth_px=3)
    assert a == b


def test_missing_values_are_refused():
    z = make_crater()
    z[10, 10] = np.nan
    with pytest.raises(ValueError):
        sp.pick_rim_point(z, X0, Y0, RES, smooth_px=3)


def test_empty_rim_zone_is_an_error():
    z = make_crater()
    with pytest.raises(ValueError):
        sp.pick_rim_point(z, X0, Y0, RES, smooth_px=3, rim_min_m=40000.0, rim_max_m=50000.0)


def test_radial_profile_rises_from_floor_to_rim():
    z = make_crater()
    prof = sp.radial_profile(z, X0, Y0, RES, 0.0, 0.0, ring_m=2000.0, block=4)
    means = [row["mean_m"] for row in prof[:5]]
    assert means == sorted(means)
    assert prof[0]["mean_m"] < -1500.0


# ------------------------------------------------------------------ pick_summit (T1.4)
def make_peaks(peaks):
    xs = X0 + (np.arange(N) + 0.5) * RES
    ys = Y0 - (np.arange(N) + 0.5) * RES
    gx, gy = np.meshgrid(xs, ys)
    z = np.zeros((N, N))
    for (px, py, h) in peaks:
        z += h * np.exp(-((gx - px) ** 2 + (gy - py) ** 2) / (2 * 600.0**2))
    return z


def test_summit_is_the_highest_peak():
    z = make_peaks([(2000.0, -3000.0, 800.0), (-6000.0, 5000.0, 1500.0)])
    r = sp.pick_summit(z, X0, Y0, RES, smooth_px=3)
    assert abs(r["x_m"] - (-6000.0)) < 100.0 and abs(r["y_m"] - 5000.0) < 100.0
    assert r["elev_smoothed_m"] == pytest.approx(1500.0, rel=0.02)


def test_summit_ignores_a_taller_spike_inside_the_edge_margin():
    z = make_peaks([(0.0, 0.0, 700.0), (X0 + 150.0, 0.0, 5000.0)])  # tall spike 150 m from the tile edge
    r = sp.pick_summit(z, X0, Y0, RES, smooth_px=3, edge_margin_m=2000.0)
    assert abs(r["x_m"]) < 100.0 and abs(r["y_m"]) < 100.0


def test_summit_reports_distance_to_the_tile_edge():
    z = make_peaks([(0.0, 0.0, 700.0)])
    r = sp.pick_summit(z, X0, Y0, RES, smooth_px=3)
    assert r["distance_to_tile_edge_m"] == pytest.approx(15000.0, abs=100.0)


def test_summit_on_a_ridge_that_runs_off_the_tile_sits_at_the_margin_and_says_so():
    xs = X0 + (np.arange(N) + 0.5) * RES
    z = np.tile(0.1 * (xs - X0), (N, 1))  # rises steadily toward +x, so the highest allowed cell is at the margin
    r = sp.pick_summit(z, X0, Y0, RES, smooth_px=3, edge_margin_m=500.0)
    assert r["distance_to_tile_edge_m"] == pytest.approx(500.0, abs=2 * RES)


def test_summit_is_repeatable_and_refuses_missing_values():
    z = make_peaks([(1000.0, 1000.0, 900.0)])
    assert sp.pick_summit(z, X0, Y0, RES, smooth_px=3) == sp.pick_summit(z, X0, Y0, RES, smooth_px=3)
    z[3, 3] = np.nan
    with pytest.raises(ValueError):
        sp.pick_summit(z, X0, Y0, RES, smooth_px=3)


def test_summit_with_no_allowed_cells_is_an_error():
    with pytest.raises(ValueError):
        sp.pick_summit(make_peaks([(0.0, 0.0, 1.0)]), X0, Y0, RES, smooth_px=3, edge_margin_m=20000.0)
