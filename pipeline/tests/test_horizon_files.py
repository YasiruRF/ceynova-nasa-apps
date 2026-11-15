"""Tests for the horizon files (data/horizon/), their generator, plot and plausibility check (T1.6).

Most tests read the committed files and sites.json, so they run in CI without any downloaded data. Tests that need the 20 m DEM skip
themselves when it is absent.
"""
import json
import pathlib
import xml.etree.ElementTree as ET

import numpy as np
import pytest
from rasterio.crs import CRS

from pipeline.horizon import dem as dm
from pipeline.horizon import files_check as fc
from pipeline.horizon import generate as gen
from pipeline.horizon import plot as pl
from pipeline.horizon import profile as pf

ROOT = pathlib.Path(__file__).resolve().parent.parent.parent
HORIZON_DIR = ROOT / "data" / "horizon"
SITES = json.loads((ROOT / "data" / "sites.json").read_text(encoding="utf-8")) if (ROOT / "data" / "sites.json").exists() else []
CURATED = ["shackleton_rim", "peak_near_shackleton", "malapert_massif", "im2_mons_mouton"]  # the T1.6 sites the value checks below describe
TERRAIN = [s for s in SITES if s["id"] in CURATED]
ALL_TERRAIN = [s for s in SITES if s["tier"] in ("terrain_20m", "terrain_60m")]  # T5.11 adds 20 m Artemis III sites and 60 m sites
HAVE_DEM = gen.DEM_PATH.exists() and gen.DEM_PATH.stat().st_size == gen.DEM_BYTES
CRS_TILE = CRS.from_string("+proj=stere +lat_0=-90 +lat_ts=-90 +lon_0=0 +x_0=0 +y_0=0 +R=1737400 +units=m +no_defs")

pytestmark = pytest.mark.skipif(not TERRAIN or not HORIZON_DIR.exists(), reason="data/sites.json or data/horizon/ not generated")


def load(site_id, cls="medium"):
    # Inspect original generated evidence even while migration is pending.
    # Production consumers use the strict pf.read_profile, which rejects v1.
    return json.loads((HORIZON_DIR / f"{site_id}_{cls}.json").read_text(encoding="utf-8"))


# ------------------------------------------------------------------ the committed files
def test_there_is_a_medium_file_for_every_terrain_aware_site():
    assert {s["id"] for s in TERRAIN} == {"shackleton_rim", "peak_near_shackleton", "malapert_massif", "im2_mons_mouton"}
    for s in TERRAIN:
        assert (HORIZON_DIR / f"{s['id']}_medium.json").exists()


def test_every_lander_class_has_a_file_for_every_terrain_aware_site_and_nothing_else():
    classes = sorted(gen.class_heights())
    assert classes == ["large", "medium", "small"]
    assert sorted(p.name for p in HORIZON_DIR.glob("*.json")) == sorted(f"{s['id']}_{c}.json" for s in ALL_TERRAIN for c in classes)


@pytest.mark.parametrize("cls", ["small", "medium", "large"])
def test_every_t511_file_matches_its_site_tier_and_source(cls):
    """Files added in T5.11: valid format 2, same coordinates as sites.json, the DEM product and resolution of the site's tier."""
    heights = gen.class_heights()
    for s in ALL_TERRAIN:
        if s["id"] in CURATED:
            continue
        doc = load(s["id"], cls)
        assert pf.validate_profile(doc) == [], s["id"]
        assert (doc["site_id"], doc["lander_class"], doc["observer_height_m"]) == (s["id"], cls, heights[cls])
        assert (doc["lat_deg"], doc["lon_deg_east"]) == (s["lat_deg"], s["lon_deg_east"])
        assert doc["n"] == 720 and doc["az_step_deg"] == 0.5 and doc["max_range_km"] == 150.0 and doc["dem"]["frame"] == "MOON_ME"
        if s["tier"] == "terrain_20m":
            assert doc["dem"]["product"] == "LDEM_80S_20MPP_ADJ" and doc["dem"]["resolution_m"] == 20.0
        else:
            assert doc["dem"]["product"] in ("SLDEM2015", "LDEM_60S_60MPP_ADJ") and 20.0 < doc["dem"]["resolution_m"] <= 60.0
        assert set(doc["valid"]) == {1} and doc["partial"] is False, s["id"]
        el = np.array(doc["elevation_deg"])
        assert -10.0 < el.min() and el.max() < 30.0 and np.abs(np.diff(np.append(el, el[0]))).max() < 3.0, s["id"]


@pytest.mark.parametrize("cls", ["small", "large"])
def test_small_and_large_files_use_the_t18_example_heights_and_the_same_ground(cls):
    heights = gen.class_heights()
    for s in TERRAIN:
        doc, medium = load(s["id"], cls), load(s["id"])
        assert pf.validate_profile(doc) == []
        assert doc["lander_class"] == cls and doc["observer_height_m"] == heights[cls]
        # same site, same DEM sample: only the observer height (and so the skyline) differs
        assert doc["ground_elevation_m"] == medium["ground_elevation_m"]
        assert (doc["lat_deg"], doc["lon_deg_east"]) == (medium["lat_deg"], medium["lon_deg_east"])
        assert s["horizon_files"][cls] == f"horizon/{s['id']}_{cls}.json"


@pytest.mark.parametrize("site_id", ["shackleton_rim", "peak_near_shackleton", "malapert_massif", "im2_mons_mouton"])
def test_each_file_is_current_or_explicitly_unavailable_pending_migration(site_id):
    doc = load(site_id)
    path = HORIZON_DIR / f"{site_id}_medium.json"
    if doc["format"] == 1:
        assert "ground_elevation_m" not in doc
        assert pf.validate_profile(doc)
        with pytest.raises(ValueError, match="terrain data unavailable.*regeneration"):
            pf.read_profile(path)
    else:
        assert doc["format"] == 2 and pf.validate_profile(doc) == []
        assert pf.read_profile(path) == doc


@pytest.mark.parametrize("site_id", ["shackleton_rim", "peak_near_shackleton", "malapert_massif", "im2_mons_mouton"])
def test_each_file_matches_its_site_in_sites_json(site_id):
    site = next(s for s in SITES if s["id"] == site_id)
    doc = load(site_id)
    assert doc["site_id"] == site_id and doc["lander_class"] == "medium"
    assert doc["lat_deg"] == site["lat_deg"] and doc["lon_deg_east"] == site["lon_deg_east"]
    assert site["horizon_files"]["medium"] == f"horizon/{site_id}_medium.json"
    assert (ROOT / "data" / site["horizon_files"]["medium"]).exists()


@pytest.mark.parametrize("site_id", ["shackleton_rim", "peak_near_shackleton", "malapert_massif", "im2_mons_mouton"])
def test_each_file_uses_the_agreed_parameters_and_is_complete(site_id):
    doc = load(site_id)
    assert doc["observer_height_m"] == 2.0 and doc["az_step_deg"] == 0.5 and doc["n"] == 720 and doc["max_range_km"] == 150.0
    assert doc["dem"]["product"] == "LDEM_80S_20MPP_ADJ" and doc["dem"]["resolution_m"] == 20.0 and doc["dem"]["frame"] == "MOON_ME"
    assert doc["dem"]["retrieved_utc"] == "2026-11-14"
    assert set(doc["valid"]) == {1} and doc["partial"] is False


@pytest.mark.parametrize("site_id", ["shackleton_rim", "peak_near_shackleton", "malapert_massif", "im2_mons_mouton"])
def test_values_are_plausible(site_id):
    el = np.array(load(site_id)["elevation_deg"])
    assert np.isfinite(el).all()
    assert -5.0 < el.min() and el.max() < 10.0
    assert np.abs(np.diff(np.append(el, el[0]))).max() < 1.0  # no wild jump between neighbouring azimuths (largest seen is 0.2)


def test_the_horizons_have_the_values_the_check_report_describes():
    # guards the numbers quoted in docs and the PR; rerun files_check if a file is regenerated on purpose
    expected = {"shackleton_rim": (-2.55, 1.05), "peak_near_shackleton": (-2.75, -0.28), "malapert_massif": (-2.69, -0.07), "im2_mons_mouton": (-1.47, 4.07)}
    for site_id, (lo, hi) in expected.items():
        el = load(site_id)["elevation_deg"]
        assert min(el) == pytest.approx(lo, abs=0.006) and max(el) == pytest.approx(hi, abs=0.006)


def test_files_are_small_and_hold_no_nan_or_null():
    for p in HORIZON_DIR.glob("*.json"):
        text = p.read_text(encoding="utf-8")
        assert p.stat().st_size < 20_000
        assert "NaN" not in text and "null" not in text and "Infinity" not in text
        json.loads(text)


# ------------------------------------------------------------------ the plot
def test_the_committed_plot_is_well_formed_and_every_point_is_inside_its_panel():
    svg = ROOT / "pipeline" / "reports" / "horizon_profiles.svg"
    root = ET.parse(svg).getroot()
    ns = "{http://www.w3.org/2000/svg}"
    lines = list(root.iter(ns + "polyline"))
    assert len(lines) == 4
    for k, line in enumerate(lines):
        pts = [tuple(map(float, p.split(","))) for p in line.get("points").split()]
        assert len(pts) == 721  # 720 azimuths plus the wrap back to 360
        top, bottom = 4 + k * pl.PANEL_H + pl.MT, 4 + k * pl.PANEL_H + pl.PANEL_H - pl.MB
        assert all(pl.ML - 0.1 <= x <= pl.W - pl.MR + 0.1 and top - 0.1 <= y <= bottom + 0.1 for x, y in pts)
    text = svg.read_text(encoding="utf-8")
    for s in TERRAIN:
        assert s["id"] in text
    assert "landing-safety" in text  # the footer states what the plot is not


def _doc(valid=None):
    n = 720
    d = pf.build_profile(type("R", (), dict(site_height_m=1500.0, observer_height_m=2.0, lat_deg=-89.0, lon_deg_east=10.0, az_step_deg=0.5, n=n, elevation_deg=np.linspace(-1, 1, n),
                                             valid=np.array(valid if valid is not None else [1] * n, dtype=np.uint8), partial=False, max_range_km=150.0, dem_resolution_m=20.0))(),
                         "x_site", "medium", "LDEM_80S_20MPP_ADJ", "2026-11-14", "2026-11-14T00:00:00Z")
    return d


def test_plot_draws_a_hatched_band_and_breaks_the_line_where_data_is_missing():
    valid = [1] * 720
    for i in range(100, 140):
        valid[i] = 0
    svg = pl.profiles_svg([_doc(valid)])
    ET.fromstring(svg)  # well formed
    assert svg.count("<rect") >= 3 and 'fill="url(#hatch)"' in svg
    assert svg.count("<polyline") == 2  # the profile is split in two around the gap


def test_plot_of_a_complete_profile_has_one_line_and_no_hatched_band():
    svg = pl.profiles_svg([_doc()])
    assert svg.count("<polyline") == 1 and 'fill="url(#hatch)"' not in svg.split("</defs>")[1]


# ------------------------------------------------------------------ the plausibility helpers
def test_horizon_interpolation_is_linear_and_wraps():
    el = [0.0, 1.0, 2.0, 3.0]  # step 90 degrees
    assert fc.interp_horizon(45.0, el, 90.0) == pytest.approx(0.5)
    assert fc.interp_horizon(315.0, el, 90.0) == pytest.approx(1.5)  # between 270 (3.0) and 360 (0.0)
    assert fc.interp_horizon(360.0, el, 90.0) == pytest.approx(0.0)
    assert fc.interp_horizon(-90.0, el, 90.0) == pytest.approx(3.0)


@pytest.mark.parametrize("clearance, state", [(0.3, "clear"), (0.25, "marginal"), (0.0, "marginal"), (-0.25, "marginal"), (-0.3, "blocked")])
def test_state_follows_the_contract_margin_rule(clearance, state):
    assert fc.classify(clearance, 0.25) == state


def test_jaggedness_wraps_around_360():
    # neighbouring steps, wrapping: 0.1, 0.1, 4.8, and 5.0 back from the last sample to the first
    assert fc.jaggedness([0.0, 0.1, 0.2, 5.0]) == (pytest.approx(5.0), pytest.approx(np.percentile([0.1, 0.1, 4.8, 5.0], 99)))


def test_rasterio_reference_uses_the_same_cell_convention_as_the_engine_reader(tmp_path):
    """The independent reader (rasterio's own rowcol/xy) and the engine's reader give the same height at random points of a real GeoTIFF."""
    import rasterio
    from rasterio.transform import from_origin

    rng = np.random.default_rng(5)
    z = rng.normal(0, 30, size=(400, 400)).astype("float32")
    left, top, res = -4000.0, 4000.0, 20.0
    path = tmp_path / "t.tif"
    with rasterio.open(path, "w", driver="GTiff", width=400, height=400, count=1, dtype="float32", crs=CRS_TILE, transform=from_origin(left, top, res, res), nodata=float("nan")) as ds:
        ds.write(z, 1)
    with rasterio.open(path) as ds, dm.RasterioDem(path) as engine:
        ref = fc.RasterioReference(ds, 0.0, 0.0, half_m=3000.0)
        xs = rng.uniform(-2500, 2500, 200)
        ys = rng.uniform(-2500, 2500, 200)
        mine = ref.bilinear(xs, ys)
        win = engine.read(1, -3000.0, -3000.0, 3000.0, 3000.0)
        theirs = np.array([dm.bilinear_at(win, x, y) for x, y in zip(xs, ys)])
    assert np.max(np.abs(mine - theirs)) < 1e-9


# ------------------------------------------------------------------ the generator
def test_the_retrieval_date_comes_from_the_data_readme():
    assert gen.dem_retrieved_date() == "2026-11-14"


def test_class_heights_come_from_lander_classes_json():
    doc = json.loads(gen.LANDER_CLASSES_PATH.read_text(encoding="utf-8"))
    assert gen.class_heights() == {k: v["height_m"] for k, v in doc["classes"].items()}
    assert all(v["example"] is True for v in doc["classes"].values())  # example values, not sourced (T1.8)


def test_a_class_missing_from_the_table_is_refused(tmp_path):
    table = tmp_path / "classes.json"
    table.write_text(json.dumps({"classes": {"medium": {"id": "medium", "height_m": 2.0}}}), encoding="utf-8")
    with pytest.raises(ValueError, match="no observer height for the 'large' class"):
        gen.generate(["large"], classes_path=table)


@pytest.mark.parametrize("bad", [-1.0, float("nan"), "2", True])
def test_bad_class_heights_are_refused(tmp_path, bad):
    table = tmp_path / "classes.json"
    table.write_text(json.dumps({"classes": {"medium": {"id": "medium", "height_m": bad}}}), encoding="utf-8")
    with pytest.raises(ValueError, match="height_m"):
        gen.class_heights(table)


def test_unknown_or_geometric_sites_are_refused(tmp_path):
    if not HAVE_DEM:
        pytest.skip("the 20 m DEM is not downloaded")
    with pytest.raises(ValueError, match="not terrain-aware"):
        gen.generate(["medium"], ["not_a_site"], tmp_path)


def test_a_missing_dem_is_a_clear_error(tmp_path):
    with pytest.raises(FileNotFoundError):
        gen.generate(["medium"], None, tmp_path, dem_path=tmp_path / "nope.tif")


@pytest.mark.skipif(not HAVE_DEM, reason="the 20 m LOLA DEM is not downloaded")
def test_regenerating_a_file_gives_the_same_horizon(tmp_path):
    written = gen.generate(["medium"], ["im2_mons_mouton"], tmp_path)
    new, old = pf.read_profile(written[0]), load("im2_mons_mouton")
    assert new["valid"] == old["valid"]
    assert np.max(np.abs(np.array(new["elevation_deg"]) - np.array(old["elevation_deg"]))) < 1e-4
    migrated = old["format"] == 1
    ignored = {"elevation_deg", "generated_utc"} | ({"format", "ground_elevation_m"} if migrated else set())
    assert {k: v for k, v in new.items() if k not in ignored} == {k: v for k, v in old.items() if k not in ignored}
    assert new["format"] == 2 and np.isfinite(new["ground_elevation_m"])


@pytest.mark.skipif(not (HAVE_DEM and fc.DEM_80.exists() and (ROOT / "data" / "kernels" / "de440s.bsp").exists()), reason="needs both DEMs and the SPICE kernels")
def test_independent_read_agrees_with_the_engine_on_the_real_dem():
    r = fc.run()
    for x in r["independent"]:
        assert x["bilinear"]["max"] < 0.01, f"{x['site']}: the engine and the independent read of the DEM differ by {x['bilinear']['max']} degrees"
    assert all(f["valid"] == f["n"] for f in r["files"])
    text = fc.render_report(r)
    for heading in ("## 1.", "## 2.", "## 3.", "## 4."):
        assert heading in text
