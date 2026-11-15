"""Tests for PGDA Product 69 raster projection and CeyNova 2024-2040 visibility comparison."""
from __future__ import annotations

import datetime

import numpy as np
import pytest

from pipeline.validation.product69_compare import (
    PRODUCT69_EARTH_TIF,
    PRODUCT69_SUN_TIF,
    SOUTH_POLAR_SITE_IDS,
    format_markdown,
    latlon_to_pixel,
    load_hourly_ephemeris,
    read_raster,
    run_comparison,
    sample_product69,
)

UTC = datetime.timezone.utc

# The Product 69 rasters are downloaded, never committed, so CI does not have them.
needs_rasters = pytest.mark.skipif(
    not (PRODUCT69_SUN_TIF.exists() and PRODUCT69_EARTH_TIF.exists()),
    reason="PGDA Product 69 rasters are not downloaded (data/validation/)",
)


def test_stereographic_projection_pole_and_bounds():
    x_m, y_m, row, col = latlon_to_pixel(-90.0, 0.0, (5058, 5058))
    assert abs(x_m) < 1e-6
    assert abs(y_m) < 1e-6
    assert (row, col) == (2529, 2529)

    # -80.0 deg is ~304 km from the south pole, outside the +/- 151.74 km 85S Product 69 box.
    x_out, y_out, row_out, col_out = latlon_to_pixel(-80.0, 0.0, (5058, 5058))
    assert np.hypot(x_out, y_out) > 151_740.0
    assert row_out is None and col_out is None


@needs_rasters
def test_product69_rasters_valid_and_in_unit_range():
    sun = read_raster(PRODUCT69_SUN_TIF)
    earth = read_raster(PRODUCT69_EARTH_TIF)
    assert sun.shape == (5058, 5058)
    assert earth.shape == (5058, 5058)

    # Inside 85S sites must hit valid non-nodata pixels within [0, 1].
    s = sample_product69(sun, -89.77978, -156.36202)
    e = sample_product69(earth, -89.77978, -156.36202)
    assert s.in_bounds and s.value is not None and 0.0 <= s.value <= 1.0
    assert e.in_bounds and e.value is not None and 0.0 <= e.value <= 1.0


@needs_rasters
def test_hourly_ephemeris_count_and_monotonic_visibility():
    hourly = load_hourly_ephemeris(range(2024, 2041))
    expected_hours = sum(
        ((datetime.datetime(y + 1, 1, 1, tzinfo=UTC) - datetime.datetime(y, 1, 1, tzinfo=UTC)).days) * 24
        for y in range(2024, 2041)
    )
    assert len(hourly) == expected_hours

    results = run_comparison()
    assert tuple(results.keys()) == SOUTH_POLAR_SITE_IDS
    for site_id, row in results.items():
        for key in ("cey_sun", "cey_earth"):
            frac = row[key]
            assert 0.0 <= frac.cautious <= frac.centre <= frac.upper_limb <= frac.optimistic <= 1.0, site_id
        # All 4 south-polar sites fall inside the square +/- 151.74 km 85S stereographic grid
        # (IM-2 is past the inscribed 85S circle radius of 151.74 km, at r=158.1 km along lon=29.2E, inside the square corner).
        assert row["p69_sun"].in_bounds and row["p69_sun"].value is not None
        assert row["p69_earth"].in_bounds and row["p69_earth"].value is not None

    md = format_markdown(results)
    assert "shackleton_rim" in md
    assert "AVGVISIB_85S_060M_201608.TIF" in md
