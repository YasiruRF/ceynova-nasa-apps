"""Observer-height integration: hypothetical terrain, not measured site elevations."""
import json
import pathlib

import numpy as np
import pytest
from rasterio.crs import CRS

from pipeline.horizon import dem as dm, horizon as hz, profile as pf, files_check as fc

ROOT = pathlib.Path(__file__).resolve().parents[2]
CRS_SPHERE = CRS.from_string("+proj=stere +lat_0=-90 +lat_ts=-90 +lon_0=0 +R=1737400 +units=m +no_defs")


@pytest.mark.parametrize("ground,total", [(1500.0, 1502.0), (-1500.0, -1498.0)])
def test_engine_serializer_and_json_describe_one_observer(tmp_path, ground, total):
    dem = dm.ArrayDem(np.full((40, 40), ground), -400.0, 400.0, 20.0, CRS_SPHERE)
    result = hz.compute_horizon(dem, -89.999, 30.0, height_m=2.0, az_step_deg=90.0, max_range_km=0.1)
    doc = pf.build_profile(result, "synthetic_height_site", "medium", "synthetic DEM", "2026-11-14")
    assert doc["ground_elevation_m"] == result.site_height_m
    assert doc["ground_elevation_m"] == pytest.approx(ground)
    assert doc["ground_elevation_m"] + doc["observer_height_m"] == pytest.approx(total)
    path = tmp_path / "profile.json"
    pf.write_profile(path, doc)
    assert pf.read_profile(path) == doc
    assert doc["elevation_deg"] == [round(float(x), pf.ELEVATION_DECIMALS) for x in result.elevation_deg]
    assert doc["valid"] == result.valid.tolist()


@pytest.mark.parametrize("height", [None, True, False, "2", -1, float("nan"), float("inf"), -float("inf")])
def test_engine_refuses_invalid_height_before_reading_the_dem(height):
    with pytest.raises(ValueError, match="finite nonnegative"):
        hz.compute_horizon(None, -85, 30, height_m=height)


def test_browser_fixture_is_exactly_the_python_serializer_output():
    result = hz.HorizonResult(-85.0, 30.0, 2.0, 1500.1234567890123, 90.0, 4,
                              np.array([0.0, 0.1, -0.2, 1.0]), np.array([1, 1, 0, 1], dtype=np.uint8),
                              True, 150.0, 20.0, [], 0)
    doc = pf.build_profile(result, "synthetic_height_site", "medium", "synthetic DEM - not NASA data",
                           "2026-11-14", "2026-11-14T00:00:00Z")
    fixture = ROOT / "tests" / "fixtures" / "horizon_v2_synthetic.json"
    assert json.loads(fixture.read_text(encoding="utf-8")) == doc


@pytest.mark.parametrize("ground,total", [(1500.0, 1502.0), (-1500.0, -1498.0)])
def test_existing_profile_check_passes_total_altitude_to_geometry(monkeypatch, ground, total):
    import spiceypy as sp
    from pipeline import geometry as geo
    from pipeline.ephemeris import generate as eph

    fixture = ROOT / "tests" / "fixtures" / "horizon_v2_synthetic.json"
    doc = json.loads(fixture.read_text(encoding="utf-8"))
    doc["ground_elevation_m"] = ground
    heights = []
    monkeypatch.setattr(sp, "kclear", lambda: None)
    monkeypatch.setattr(sp, "furnsh", lambda _: None)
    monkeypatch.setattr(eph, "unix_to_et", lambda _: 0.0)
    monkeypatch.setattr(geo, "body_vector_moon_me", lambda *a: np.array([1.0, 2.0, 3.0]))

    def record_sky(vector, lat, lon, altitude, radius):
        heights.append(altitude)
        assert (lat, lon) == (doc["lat_deg"], doc["lon_deg_east"])
        return {"az_deg": 0.0, "el_deg": 1.0, "angrad_deg": 0.2}

    monkeypatch.setattr(geo, "sky_of", record_sky)
    assert len(fc.t12_illustration(doc)) == 4
    assert heights == [total] * 4


def test_existing_profile_check_refuses_a_legacy_profile():
    with pytest.raises(ValueError, match="terrain data unavailable"):
        fc.t12_illustration({"format": 1})
