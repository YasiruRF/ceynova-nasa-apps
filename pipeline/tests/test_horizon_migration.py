"""Tests for pipeline/horizon/migration_check.py (horizon format 1 -> 2 evidence). Synthetic profiles, so CI runs them without the DEM."""
from __future__ import annotations

import copy
import json
import subprocess

import pytest

from pipeline.horizon import migration_check as mc


def pair():
    new = {
        "format": 2, "site_id": "s", "lander_class": "medium", "ground_elevation_m": -1234.5678901, "observer_height_m": 2.0,
        "lat_deg": -89.5, "lon_deg_east": 10.0, "az_step_deg": 0.5, "az_zero": "north", "az_direction": "clockwise", "n": 720,
        "elevation_deg": [0.5] * 720, "valid": [1] * 720, "max_range_km": 150, "partial": False,
        "dem": {"product": "LDEM_80S_20MPP_ADJ", "resolution_m": 20, "frame": "MOON_ME", "retrieved_utc": "2026-11-14"},
        "method": "great-circle ray march, curvature included", "generated_utc": "2026-11-14T17:00:00Z",
    }
    old = {k: v for k, v in copy.deepcopy(new).items() if k != "ground_elevation_m"}
    old["format"] = 1
    old["generated_utc"] = "2026-11-14T09:00:00Z"
    return old, new


def test_clean_migration_has_no_problems_and_negative_ground_is_valid():
    old, new = pair()
    assert mc.compare(old, new) == []


@pytest.mark.parametrize("key,value", [("lat_deg", -89.4), ("observer_height_m", 5.0), ("site_id", "t"), ("max_range_km", 100)])
def test_changed_calculation_inputs_are_reported(key, value):
    old, new = pair()
    new[key] = value
    assert any(key in p for p in mc.compare(old, new))


def test_changed_skyline_or_mask_is_reported():
    old, new = pair()
    new["elevation_deg"] = [0.5] * 719 + [0.6]
    assert any("elevation_deg differs at 1 azimuths" in p for p in mc.compare(old, new))
    old, new = pair()
    new["valid"] = [1] * 719 + [0]
    new["partial"] = True
    probs = mc.compare(old, new)
    assert any("valid mask" in p for p in probs) and any("partial" in p for p in probs)


def test_missing_or_non_finite_ground_fails_validation():
    old, new = pair()
    new["ground_elevation_m"] = float("nan")
    assert mc.compare(old, new)
    old, new = pair()
    del new["ground_elevation_m"]
    assert mc.compare(old, new)


def test_negative_observer_height_fails():
    old, new = pair()
    old["observer_height_m"] = new["observer_height_m"] = -1.0
    assert any("observer_height_m" in p for p in mc.compare(old, new))


def test_committed_profiles_are_a_clean_migration_of_the_legacy_commit():
    """Real data: every committed profile against its format-1 original in git (skips without git history)."""
    try:
        subprocess.run(["git", "cat-file", "-e", f"{mc.LEGACY_COMMIT}^{{commit}}"], cwd=mc.ROOT, check=True, capture_output=True)
    except (subprocess.CalledProcessError, FileNotFoundError):
        pytest.skip("legacy commit not available (shallow clone or no git)")
    paths = [mc.gen.OUT_DIR / f"{s}_medium.json" for s in mc.LEGACY_SITES]
    assert len(paths) == 4 and all(p.exists() for p in paths)
    for p in paths:
        new = json.loads(p.read_text(encoding="utf-8"))
        assert mc.compare(mc.legacy(p), new) == [], p.name
