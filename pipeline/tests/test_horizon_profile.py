"""Tests for pipeline/horizon/profile.py (horizon file format, CONTRACTS section 4). Made-up data only; runs in CI."""
import copy
import json
from types import SimpleNamespace

import numpy as np
import pytest

from pipeline.horizon import profile as pf


def fake_result(n=720, partial=False, nan_at=None, invalid=()):
    elev = np.linspace(-2.0, 1.0, n)
    valid = np.ones(n, dtype=np.uint8)
    for i in invalid:
        valid[i] = 0
    if nan_at is not None:
        elev[nan_at] = np.nan
    return SimpleNamespace(site_height_m=1500.1234567890123, observer_height_m=2.0, lat_deg=-89.77978, lon_deg_east=-156.36202, az_step_deg=360.0 / n, n=n, elevation_deg=elev, valid=valid,
                           partial=bool(len(invalid)) or partial, max_range_km=150.0, dem_resolution_m=20.0)


def make(**kw):
    return pf.build_profile(fake_result(**kw), "shackleton_rim", "medium", "LDEM_80S_20MPP_ADJ", "2026-11-14", "2026-11-14T00:00:00Z")


def test_a_built_profile_is_valid_and_has_the_contract_keys_in_order():
    doc = make()
    assert pf.validate_profile(doc) == []
    assert list(doc) == pf.KEYS
    assert list(doc["dem"]) == pf.DEM_KEYS


def test_built_values_follow_the_contract():
    doc = make()
    assert doc["format"] == 2 and doc["az_zero"] == "north" and doc["az_direction"] == "clockwise"
    assert doc["n"] == 720 and len(doc["elevation_deg"]) == 720 and len(doc["valid"]) == 720
    assert doc["dem"]["frame"] == "MOON_ME" and doc["dem"]["resolution_m"] == 20.0
    assert doc["method"] == "great-circle ray march, curvature included"
    assert doc["partial"] is False and set(doc["valid"]) == {1}


def test_elevations_are_rounded_to_five_decimals():
    doc = make()
    assert all(round(x, 5) == x for x in doc["elevation_deg"])


@pytest.mark.parametrize("ground", [1500.1234567890123, -1500.1234567890123, 0.0])
def test_ground_height_is_exported_without_rounding_and_survives_json(tmp_path, ground):
    result = fake_result()
    result.site_height_m = ground
    doc = pf.build_profile(result, "synthetic", "medium", "synthetic DEM", "2026-11-14")
    assert doc["ground_elevation_m"] == result.site_height_m
    path = tmp_path / "profile.json"
    pf.write_profile(path, doc)
    assert pf.read_profile(path)["ground_elevation_m"] == ground


@pytest.mark.parametrize("field", ["site_height_m", "observer_height_m"])
@pytest.mark.parametrize("value", [None, True, False, "1500", float("nan"), float("inf"), -float("inf")])
def test_serializer_rejects_invalid_height_inputs(field, value):
    result = fake_result()
    setattr(result, field, value)
    with pytest.raises(ValueError, match="finite"):
        pf.build_profile(result, "synthetic", "medium", "synthetic DEM", "2026-11-14")


@pytest.mark.parametrize("field", ["ground_elevation_m", "observer_height_m"])
@pytest.mark.parametrize("value", [None, True, False, "2", float("nan"), float("inf"), -float("inf")])
def test_validator_rejects_invalid_height_metadata(field, value):
    doc = make()
    doc[field] = value
    assert any(field in error for error in pf.validate_profile(doc))


def test_missing_height_and_legacy_profiles_are_unavailable(tmp_path):
    for missing in ("ground_elevation_m", "observer_height_m"):
        result = fake_result()
        delattr(result, "site_height_m" if missing == "ground_elevation_m" else missing)
        with pytest.raises(ValueError):
            pf.build_profile(result, "synthetic", "medium", "synthetic DEM", "2026-11-14")
        doc = make()
        del doc[missing]
        assert pf.validate_profile(doc)
    legacy = make()
    legacy["format"] = 1
    del legacy["ground_elevation_m"]
    path = tmp_path / "legacy.json"
    path.write_text(json.dumps(legacy), encoding="utf-8")
    with pytest.raises(ValueError, match="terrain data unavailable.*regeneration"):
        pf.read_profile(path)


def test_negative_observer_height_is_rejected_before_export():
    result = fake_result()
    result.observer_height_m = -1.0
    with pytest.raises(ValueError, match="nonnegative"):
        pf.build_profile(result, "synthetic", "medium", "synthetic DEM", "2026-11-14")


def test_invalid_azimuths_keep_their_numbers_and_set_partial():
    doc = make(invalid=(10, 11, 12))
    assert doc["valid"][10:13] == [0, 0, 0] and doc["partial"] is True
    assert all(isinstance(x, float) for x in doc["elevation_deg"])  # still normal numbers
    assert pf.validate_profile(doc) == []


def test_a_site_with_an_azimuth_that_has_no_sample_gets_no_file():
    with pytest.raises(ValueError, match="outside_dem"):
        make(nan_at=5)


def test_unknown_lander_class_is_refused():
    with pytest.raises(ValueError):
        pf.build_profile(fake_result(), "x", "huge", "p", "2026-11-14")


def test_a_different_azimuth_step_gives_a_different_n():
    doc = pf.build_profile(fake_result(n=72), "x", "small", "p", "2026-11-14")
    assert doc["n"] == 72 and doc["az_step_deg"] == 5.0 and pf.validate_profile(doc) == []


# ------------------------------------------------------------------ the validator catches mistakes
def broken(mutator):
    doc = make()
    mutator(doc)
    return pf.validate_profile(doc)


@pytest.mark.parametrize("name, mutator, text", [
    ("wrong length", lambda d: d["elevation_deg"].pop(), "exactly n"),
    ("valid length", lambda d: d["valid"].append(1), "exactly n"),
    ("n times step", lambda d: d.update(n=719), "equal 360"),
    ("nan", lambda d: d["elevation_deg"].__setitem__(3, float("nan")), "finite"),
    ("null", lambda d: d["elevation_deg"].__setitem__(3, None), "finite"),
    ("infinity", lambda d: d["elevation_deg"].__setitem__(3, float("inf")), "finite"),
    ("out of range", lambda d: d["elevation_deg"].__setitem__(3, 95.0), "outside -90 to 90"),
    ("valid value", lambda d: d["valid"].__setitem__(0, 2), "only 0 and 1"),
    ("valid bool", lambda d: d["valid"].__setitem__(0, True), "only 0 and 1"),
    ("partial mismatch", lambda d: d.update(partial=True), "partial must be true exactly"),
    ("partial missing", lambda d: (d["valid"].__setitem__(4, 0)), "partial must be true exactly"),
    ("azimuth zero", lambda d: d.update(az_zero="east"), "zero at north"),
    ("direction", lambda d: d.update(az_direction="counter-clockwise"), "clockwise"),
    ("frame", lambda d: d["dem"].update(frame="J2000"), "MOON_ME"),
    ("lander class", lambda d: d.update(lander_class="tiny"), "lander_class"),
    ("negative height", lambda d: d.update(observer_height_m=-1.0), "observer_height_m"),
    ("range", lambda d: d.update(max_range_km=0), "max_range_km"),
    ("method", lambda d: d.update(method="guess"), "method text"),
    ("generated", lambda d: d.update(generated_utc="yesterday"), "generated_utc"),
    ("latitude", lambda d: d.update(lat_deg=-95.0), "latitude"),
    ("retrieved", lambda d: d["dem"].update(retrieved_utc="soon"), "retrieved_utc"),
])
def test_validator_catches(name, mutator, text):
    assert any(text in p for p in broken(mutator)), f"{name}: {broken(mutator)}"


def test_validator_rejects_extra_or_missing_or_reordered_keys():
    doc = make()
    extra = dict(doc, invalid_azimuths=[])
    assert "keys differ" in pf.validate_profile(extra)[0]
    missing = {k: v for k, v in doc.items() if k != "method"}
    assert "keys differ" in pf.validate_profile(missing)[0]
    reordered = dict(reversed(list(doc.items())))
    assert "keys differ" in pf.validate_profile(reordered)[0]
    assert pf.validate_profile([1, 2]) == ["the file is not a JSON object"]


# ------------------------------------------------------------------ writing and reading
def test_write_then_read_round_trips(tmp_path):
    doc = make(invalid=(7,))
    path = tmp_path / "h" / "site_medium.json"
    pf.write_profile(path, doc)
    assert pf.read_profile(path) == doc
    text = path.read_text(encoding="utf-8")
    assert json.loads(text) == doc
    assert text.count("\n") < 25  # one key per line, arrays on one line
    assert "NaN" not in text and "null" not in text


def test_writer_refuses_an_invalid_profile(tmp_path):
    doc = make()
    doc["valid"][0] = 5
    with pytest.raises(ValueError, match="not writing"):
        pf.write_profile(tmp_path / "x.json", doc)
    assert not (tmp_path / "x.json").exists()


def test_dumps_does_not_change_the_data():
    doc = make(invalid=(1, 2))
    assert json.loads(pf.dumps(doc)) == copy.deepcopy(doc)
