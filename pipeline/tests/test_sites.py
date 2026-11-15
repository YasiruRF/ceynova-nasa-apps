"""Tests for pipeline/sites/build.py and the committed data/sites.json (T1.4).

The builder tests use made-up tile points and run everywhere. The committed-file tests read data/sites.json, which is in
the repository, so they run in CI too. The last test re-derives the three tile points from the real tiles and skips
without them.
"""
import json
import pathlib

import pytest

from pipeline.sites import build as sb

ROOT = pathlib.Path(__file__).resolve().parent.parent.parent
SITES_JSON = ROOT / "data" / "sites.json"
TILES_PRESENT = all((sb.DEM_DIR / f"{s['tile']}_final_adj_5mpp_surf.tif").exists() for s in sb.TILE_SITES)

CONTRACT_KEYS = ["id", "name", "mission", "category", "lat_deg", "lon_deg_east", "coord_kind", "coord_source", "coord_note", "tier", "frame", "horizon_files", "date_landed_utc", "verified"]


def fake_points():
    base = {"elev_pixel_m": 1700.0, "elev_smoothed_m": 1698.0, "bytes": 1, "tile_max_smoothed_m": 1700.0, "distance_to_tile_edge_m": 5000.0}
    return {
        "shackleton_rim": {**base, "lat_deg": -89.77978104, "lon_deg_east": -156.36202465, "params": {"rim_min_m": 8000.0, "rim_max_m": 12000.0, "edge_margin_m": 500.0}},
        "peak_near_shackleton": {**base, "lat_deg": -89.5, "lon_deg_east": 10.0, "params": {"edge_margin_m": 500.0}},
        "malapert_massif": {**base, "lat_deg": -86.0, "lon_deg_east": 0.0, "params": {"edge_margin_m": 500.0}},
    }


@pytest.fixture()
def entries():
    return sb.build_entries(fake_points())


# ------------------------------------------------------------------ builder
def test_there_are_27_sites_in_the_agreed_order(entries):
    assert [e["id"] for e in entries] == sb.SITE_ORDER
    assert len(entries) == 27  # 10 from T1.4, 7 Artemis III candidate sites and 10 Constellation regions (T5.11)


def test_every_entry_has_exactly_the_contract_keys_in_order(entries):
    for e in entries:
        assert list(e) == CONTRACT_KEYS


def test_a_valid_catalogue_has_no_problems(entries):
    assert sb.validate_entries(entries) == []


def test_nothing_is_verified_by_the_builder(entries):
    assert all(e["verified"] is False for e in entries)


def test_every_site_is_terrain_aware_at_20_or_60_m(entries):
    t20 = {e["id"] for e in entries if e["tier"] == "terrain_20m"}
    assert t20 == {"shackleton_rim", "peak_near_shackleton", "malapert_massif", "im2_mons_mouton"} | {a["id"] for a in sb.ARTEMIS_SITES if a["tier"] == "terrain_20m"}
    t60 = {e["id"] for e in entries if e["tier"] == "terrain_60m"}
    assert {"apollo11", "apollo15", "apollo17", "change4", "blue_ghost_1", "im1_odysseus", "peak_near_cabeus_b_pcb01"} <= t60
    assert {c["id"] for c in sb.CX_SITES} <= t60
    assert sum(e["tier"] == "geometric" for e in entries) == 0


def test_new_sites_are_representative_points_with_their_sources(entries):
    by = {e["id"]: e for e in entries}
    for a in sb.ARTEMIS_SITES:
        e = by[a["id"]]
        assert e["category"] == "artemis_region" and e["coord_kind"] == "representative" and e["coord_source"] == sb.WUELLER
        assert (e["lat_deg"], e["lon_deg_east"]) == (float(a["lat_s"]), float(a["lon_s"]))
        assert "not a NASA-selected landing point" in e["coord_note"] and "unverified" in e["coord_note"]
    for c in sb.CX_SITES:
        e = by[c["id"]]
        assert e["id"].startswith("cx_") and e["category"] == "candidate" and e["coord_kind"] == "representative"
        assert e["coord_source"].endswith("CX_TARGETS_180.DBF") and "not a landing point" in e["coord_note"]
        assert abs(e["lat_deg"]) <= sb.SLDEM_LAT_LIMIT


def test_terrain_sites_have_three_horizon_files_and_geometric_sites_have_none(entries):
    for e in entries:
        if e["tier"] in sb.TERRAIN_TIERS:
            assert e["horizon_files"] == {c: f"horizon/{e['id']}_{c}.json" for c in ("small", "medium", "large")}
        else:
            assert e["horizon_files"] is None


def test_every_site_has_a_url_source_a_kind_and_a_note(entries):
    for e in entries:
        assert e["coord_source"].startswith("https://")
        assert e["coord_kind"] in sb.COORD_KINDS
        assert len(e["coord_note"]) > 40


def test_known_sources_are_the_pages_that_were_read(entries):
    by = {e["id"]: e for e in entries}
    assert by["im1_odysseus"]["coord_source"].startswith("https://www.nasa.gov/missions/lro/")
    assert by["change4"]["coord_source"] == "https://www.lroc.asu.edu/posts/1087"
    assert by["im2_mons_mouton"]["coord_source"] == "https://lroc.im-ldi.com/images/1408"
    assert all(by[a]["coord_source"] == sb.NSSDC for a in ("apollo11", "apollo15", "apollo17"))


def test_published_coordinates_match_what_the_pages_state(entries):
    by = {e["id"]: (e["lat_deg"], e["lon_deg_east"]) for e in entries}
    assert by["apollo11"] == (0.67416, 23.47314)
    assert by["apollo15"] == (26.13239, 3.6333)
    assert by["apollo17"] == (20.1911, 30.7723)
    assert by["im1_odysseus"] == (-80.13, 1.44)
    assert by["change4"] == (-45.457, 177.589)
    assert by["im2_mons_mouton"] == (-84.7906, 29.1957)
    assert by["blue_ghost_1"] == (18.562, 61.810)


def test_blue_ghost_uses_the_nssdc_touchdown_position(entries):
    bg = next(e for e in entries if e["id"] == "blue_ghost_1")
    assert bg["coord_kind"] == "touchdown" and bg["coord_source"] == sb.NSSDC_ARTIFACTS
    assert "18.562 N, 61.810 E" in bg["coord_note"] and "pre-landing target" in bg["coord_note"]


def test_tile_sites_are_labelled_representative_points_not_landing_sites(entries):
    for e in entries[:3]:
        assert e["coord_kind"] == "representative"
        assert "not an official landing point" in e["coord_note"]
        assert "not been checked against NASA's site list" in e["coord_note"]


def test_apollo_landing_dates_are_not_invented(entries):
    assert all(e["date_landed_utc"] is None for e in entries if e["category"] == "apollo")


def test_im2_note_gives_both_positions_and_their_derived_gap(entries):
    note = next(e for e in entries if e["id"] == "im2_mons_mouton")["coord_note"]
    assert "84.7906" in note and "84.78 S, 29.13 E" in note and "km apart (derived" in note


def test_great_circle_distance():
    assert sb.great_circle_km(0, 0, 0, 90) == pytest.approx(3.14159265 / 2 * 1737.4, rel=1e-6)
    assert sb.great_circle_km(10, 20, 10, 20) == 0.0


# ------------------------------------------------------------------ validation catches mistakes
def test_validation_rejects_a_verified_site(entries):
    entries[0]["verified"] = True
    assert any("verified must be false" in p for p in sb.validate_entries(entries))


def test_validation_rejects_a_missing_source_url(entries):
    entries[4]["coord_source"] = "my memory"
    assert any("coord_source" in p for p in sb.validate_entries(entries))


def test_validation_rejects_a_terrain_site_outside_the_dem(entries):
    entries[0]["lat_deg"] = -70.0
    assert any("inside the 80 S DEM" in p for p in sb.validate_entries(entries))
    cx = next(i for i, e in enumerate(entries) if e["id"] == "cx_tycho")
    entries[cx]["lat_deg"] = 58.0  # a 150 km patch would leave SLDEM2015
    assert any("60 m terrain sites need" in p for p in sb.validate_entries(entries))


def test_validation_rejects_horizon_files_on_a_geometric_site(entries):
    entries[4]["tier"] = "geometric"
    entries[4]["horizon_files"] = {"small": "x", "medium": "y", "large": "z"}
    assert any("geometric site must have horizon_files null" in p for p in sb.validate_entries(entries))


def test_validation_rejects_wrong_count_and_extra_keys(entries):
    assert any("expected 27" in p for p in sb.validate_entries(entries[:9]))
    entries[2]["extra"] = 1
    assert any("keys differ" in p for p in sb.validate_entries(entries))


def test_validation_rejects_duplicate_ids(entries):
    entries[1]["id"] = entries[0]["id"]
    assert any("duplicate" in p for p in sb.validate_entries(entries))


def test_report_lists_every_site_and_says_nothing_is_verified(entries):
    pts = {k: {**v, "distance_to_tile_edge_m": 5000.0} for k, v in fake_points().items()}
    text = sb.render_report(entries, pts, "2026-01-01T00:00:00Z")
    assert "`verified: false`" in text
    assert text.count("| https://") + text.count("https://") >= 10
    for e in entries:
        assert e["name"] in text


def test_report_warns_when_a_summit_is_at_the_tile_edge(entries):
    pts = {k: {**v, "distance_to_tile_edge_m": 520.0} for k, v in fake_points().items()}
    assert "may continue beyond this tile" in sb.render_report(entries, pts, "t")


# ------------------------------------------------------------------ the committed file
@pytest.mark.skipif(not SITES_JSON.exists(), reason="data/sites.json not generated")
def test_committed_sites_json_is_valid():
    entries = json.loads(SITES_JSON.read_text(encoding="utf-8"))
    assert sb.validate_entries(entries) == []
    assert [e["id"] for e in entries] == sb.SITE_ORDER


@pytest.mark.skipif(not SITES_JSON.exists(), reason="data/sites.json not generated")
def test_committed_file_matches_the_builders_source_table():
    committed = {e["id"]: e for e in json.loads(SITES_JSON.read_text(encoding="utf-8"))}
    for src in sb.SOURCE_SITES:
        assert (committed[src["id"]]["lat_deg"], committed[src["id"]]["lon_deg_east"]) == (src["lat_deg"], src["lon_deg_east"])
        assert committed[src["id"]]["coord_source"] == src["coord_source"]


@pytest.mark.skipif(not (SITES_JSON.exists() and TILES_PRESENT), reason="needs data/sites.json and the three 5 m tiles")
def test_tile_points_are_reproducible_from_the_tiles():
    committed = {e["id"]: e for e in json.loads(SITES_JSON.read_text(encoding="utf-8"))}
    for spec in sb.TILE_SITES:
        p = sb.tile_point(spec)
        assert round(p["lat_deg"], 5) == committed[spec["id"]]["lat_deg"]
        assert round(p["lon_deg_east"], 5) == committed[spec["id"]]["lon_deg_east"]


@pytest.mark.skipif(not (SITES_JSON.exists() and TILES_PRESENT), reason="needs data/sites.json and the three 5 m tiles")
def test_published_coordinates_land_on_the_chosen_terrain_by_an_independent_projection():
    """Round trip with the closed form from CONTRACTS section 4 (not PROJ): coordinates -> map metres -> tile pixel.

    The rounded latitude and longitude in sites.json must fall within a few pixels of the chosen cell and read nearly its elevation.
    """
    import rasterio

    from pipeline.first_result import polar_stereo_closed_form

    committed = {e["id"]: e for e in json.loads(SITES_JSON.read_text(encoding="utf-8"))}
    for spec in sb.TILE_SITES:
        e = committed[spec["id"]]
        x, y = polar_stereo_closed_form(e["lon_deg_east"], e["lat_deg"])
        with rasterio.open(sb.DEM_DIR / f"{spec['tile']}_final_adj_5mpp_surf.tif") as ds:
            z = ds.read(1)
            row, col = ds.index(x, y)
        ref = sb.tile_point(spec)
        assert abs(row - ref["row"]) <= 2 and abs(col - ref["col"]) <= 2, f"{spec['id']}: rounded coordinates are {row - ref['row']}, {col - ref['col']} pixels from the chosen cell"
        assert abs(float(z[row, col]) - ref["elev_pixel_m"]) < 10.0
