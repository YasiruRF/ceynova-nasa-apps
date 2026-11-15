"""Tests for pipeline/horizon/dem75_check.py helpers on small synthetic DEMs (no network, no downloaded data)."""
from __future__ import annotations

import math

import numpy as np
from rasterio.crs import CRS

from pipeline.horizon import dem75_check as dc
from pipeline.horizon import dem as dm
from pipeline.horizon import horizon as hz

CRS_POLAR = CRS.from_string("+proj=stere +lat_0=-90 +lat_ts=-90 +lon_0=0 +x_0=0 +y_0=0 +R=1737400 +units=m +no_defs")
LAT, LON = -89.0, 0.0  # about 30 km from the pole


def site_xy():
    x, y = hz.project_lonlat(CRS_POLAR, np.array([LON]), np.array([LAT]))
    return float(x[0]), float(y[0])


def square_dem(half_km: float, res: float, z: float | np.ndarray = 100.0):
    """A DEM centred on the site, `half_km` either side, constant height `z` unless an array is given."""
    sx, sy = site_xy()
    n = int(2 * half_km * 1000 / res)
    arr = np.full((n, n), z, dtype=float) if np.isscalar(z) else z
    return dm.ArrayDem(arr, sx - half_km * 1000, sy + half_km * 1000, res, CRS_POLAR)


def test_identical_dems_give_zero_height_differences():
    a, b = square_dem(15, 100.0), square_dem(15, 100.0)
    d = dc.height_diffs(a, b, LAT, LON)
    assert d.size == 21 * 21 and np.all(d == 0.0)


def test_a_constant_offset_shows_up_and_points_outside_one_dem_are_skipped():
    a, b = square_dem(15, 100.0, 100.0), square_dem(5, 100.0, 103.0)  # b covers only the middle 10 km
    d = dc.height_diffs(a, b, LAT, LON)
    assert 0 < d.size < 21 * 21
    assert np.allclose(d, 3.0)


def test_rays_inside_counts_rays_that_end_within_the_extent():
    big, small = square_dem(200, 2000.0), square_dem(50, 1000.0)
    assert dc.rays_inside(big, LAT, LON, n=72, range_km=150) == 72
    assert dc.rays_inside(small, LAT, LON, n=72, range_km=150) == 0


def test_compare_horizons_uses_only_azimuths_valid_in_both():
    def res(elev, valid):
        return hz.HorizonResult(LAT, LON, 2.0, 0.0, 90.0, 4, np.array(elev, float), np.array(valid, np.uint8), False, 150.0, 20.0, [], 0)
    a = res([1.0, 2.0, 3.0, 4.0], [1, 1, 0, 1])
    b = res([1.1, 1.8, 9.0, 4.0], [1, 1, 1, 0])
    c = dc.compare_horizons(a, b)
    assert c["n_both"] == 2
    assert math.isclose(c["max_abs"], 0.2, abs_tol=1e-12)
    assert math.isclose(c["mean"], (0.1 - 0.2) / 2, abs_tol=1e-12)


def test_stats_text_handles_no_points():
    assert dc.stats(np.array([])) == "no shared points"
    assert "3 points" in dc.stats(np.array([1.0, -2.0, 0.5]))
