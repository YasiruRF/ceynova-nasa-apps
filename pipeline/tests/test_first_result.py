"""Tests for pipeline/first_result.py.

Helper tests use made-up data and run everywhere (CI has no tile and no kernels).
The last test needs the real Site04 tile, the kernels and the saved Horizons replies; it skips without them.
"""
import math

import pytest
from rasterio.crs import CRS

from pipeline import first_result as fr
from pipeline import horizons as hz

# Same projection as the PGDA tiles: south polar stereographic, true scale at the pole, 1737.4 km sphere.
TILE_CRS = CRS.from_string("+proj=stere +lat_0=-90 +lat_ts=-90 +lon_0=0 +x_0=0 +y_0=0 +R=1737400 +units=m +no_defs")


@pytest.mark.parametrize("lon, lat", [(0.0, -89.9), (90.0, -89.5), (-156.36, -89.78), (127.8, -89.72), (180.0, -89.0), (-45.0, -88.0)])
def test_closed_form_agrees_with_the_crs_both_ways(lon, lat):
    x, y = fr.polar_stereo_closed_form(lon, lat)
    lon2, lat2 = fr.xy_to_lonlat(TILE_CRS, x, y)
    assert lat2 == pytest.approx(lat, abs=1e-9)
    assert (lon2 - lon + 180) % 360 - 180 == pytest.approx(0.0, abs=1e-7)


def test_axis_orientation_matches_the_contract():
    # on longitude 0 the point lies on the +y axis; on longitude 90 east it lies on the +x axis
    x, y = fr.polar_stereo_closed_form(0.0, -89.0)
    assert x == pytest.approx(0.0, abs=1e-6) and y > 0
    lon, lat = fr.xy_to_lonlat(TILE_CRS, 0.0, 5000.0)
    assert lon == pytest.approx(0.0, abs=1e-9)
    lon, lat = fr.xy_to_lonlat(TILE_CRS, 5000.0, 0.0)
    assert lon == pytest.approx(90.0, abs=1e-9)


def test_angle_diff_wraps_azimuth():
    assert fr.angle_diff_deg(359.9, 0.1) == pytest.approx(-0.2)
    assert fr.angle_diff_deg(0.1, 359.9) == pytest.approx(0.2)
    assert fr.angle_diff_deg(10.0, 10.0) == 0.0


def test_ang_diameter_arcsec():
    assert fr.ang_diameter_arcsec(0.5) == pytest.approx(3600.0)


def test_header_line_collapses_spaces():
    raw = "Center pole/equ : MEAN_ME (high precision)        {East-longitude positive}\nOther: x\n"
    assert fr.header_line(raw, "Center pole/equ") == "MEAN_ME (high precision) {East-longitude positive}"
    assert fr.header_line(raw, "Missing") == "not found"


def _v(variant, d_az, d_el, utc="t1", body="sun"):
    return {"utc": utc, "body": body, "variant": variant, "d_az": d_az, "d_el": d_el}


def test_variant_summary_takes_the_largest_absolute_difference():
    vs = fr.variant_summary([_v("A", 0.001, -0.002), _v("A", -0.004, 0.0005, utc="t2"), _v("C", 0.07, 0.0)])
    assert vs["A"] == {"max_az": 0.004, "max_el": 0.002}
    assert vs["C"]["max_az"] == 0.07


def test_max_gap_between_two_methods():
    rows = [_v("A", 0.0, 0.0), _v("B", 0.0, 0.0), _v("A", 0.001, 0.0, utc="t2"), _v("B", 0.0015, 0.0, utc="t2")]
    assert fr.max_gap_between(rows, "A", "B") == pytest.approx(0.0005)


def test_threshold_matches_the_task_text():
    assert fr.THRESHOLD_DEG == 0.05


def test_two_validation_times_are_a_week_apart_and_in_utc():
    t1, t2 = fr.UTC_TIMES
    assert (t2 - t1).days == 7
    assert t1.tzinfo is not None and t1.utcoffset().total_seconds() == 0


def test_validation_times_are_inside_kernel_coverage():
    assert all(1850 < t.year < 2150 for t in fr.UTC_TIMES)


# ------------------------------------------------------------------ real data (skipped in CI)
def _real_inputs_present():
    saved = list(hz.CACHE_DIR.glob("site04_rim_sun_*.txt")) and list(hz.CACHE_DIR.glob("site04_rim_earth_*.txt"))
    kernels = (fr.ROOT / "data" / "kernels" / "de440s.bsp").exists()
    return fr.TILE.exists() and kernels and bool(saved)


@pytest.mark.skipif(not _real_inputs_present(), reason="needs the Site04 tile, the SPICE kernels and the saved Horizons replies")
def test_real_run_passes_gate_g1():
    r = fr.run()
    assert r["ok"] is True
    assert r["worst_deg"] < fr.THRESHOLD_DEG
    assert len(r["comparison"]) == 4
    p = r["pick"]
    assert -90.0 < p["lat_deg"] < -89.0
    assert abs(p["closed_form_dx_m"]) < 0.01 and abs(p["closed_form_dy_m"]) < 0.01
    text = fr.render_report(r)
    assert "G1: PASSED" in text
    assert math.isfinite(r["height_m"])
