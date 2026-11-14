"""Supplementary height validation: synthetic requests only, plus optional cached real replay."""
import copy
import datetime as dt
import hashlib
import json

import pytest

from pipeline import horizons as hz
from pipeline.validation import horizons_compare as baseline
from pipeline.validation import production_height_compare as production

TIMES = (dt.datetime(2026, 11, 14, 12, tzinfo=baseline.UTC), dt.datetime(2026, 11, 21, 12, tzinfo=baseline.UTC))


@pytest.fixture(autouse=True)
def no_live_requests(monkeypatch):
    def forbidden(*args, **kwargs):
        pytest.fail("tests must never request live Horizons data")
    monkeypatch.setattr(hz.urllib.request, "urlopen", forbidden)


def observers():
    return production.select_observers(baseline.load_catalogue(baseline.CATALOGUE), production.HORIZON_DIR, TIMES)


def raw_reply(site, body):
    lines = ["SYNTHETIC - NOT NASA DATA",
             f"Target body name: {body} ({hz.BODY_IDS[body]}) {{source: SYNTHETIC}}",
             "Center body name: Moon (301)",
             "Center geodetic: " + site["site_coord"].strip("'") + " {E-lon(deg),Lat(deg),Alt(km)}",
             "Center pole/equ: MEAN_ME {East-longitude positive}",
             "Center radii: 1737.4, 1737.4, 1737.4 km",
             "Target radii: 695700, 695700, 695700 km",
             "Atmos refraction: NO (AIRLESS)",
             "Date__(UT)__HR:MN:SC.fff Azi____(a-app)___Elev Ang-diam delta deldot", "$$SOE"]
    for stamp in TIMES:
        lines.append(f" {stamp:%Y-%b-%d %H:%M:%S}.000 *i 359.900000 5.000000 3600.000 1.0000000000E+05 0.0000000")
    return "\n".join(lines + ["$$EOE", ""])


def store_cache(site, body, directory):
    params = hz.build_params(body, site["lon_deg_east"], site["lat_deg"], site["altitude_m"] / 1000, list(TIMES))
    path = hz.cache_path(params, f"t19_production_medium_{site['id']}_{body}")
    path.write_text(raw_reply(site, body), encoding="utf-8")
    return path


def test_migrated_profiles_supply_full_altitudes_and_explicit_apollo_assumption():
    sites = observers()
    assert [s["id"] for s in sites] == list(baseline.REQUIRED_SITE_IDS)
    for site in sites[:-1]:
        doc = json.loads((production.HORIZON_DIR / site["profile"].split("/")[-1]).read_text())
        assert site["total_altitude_m"] == doc["ground_elevation_m"] + doc["observer_height_m"]
        assert site["profile_sha256"]
        assert abs(site["altitude_m"] - site["total_altitude_m"]) <= 0.0005
        assert site["altitude_m"] > 1000  # guards accidental substitution of the 2 m mast height
    assert sites[-1]["ground_elevation_m"] == 0
    assert sites[-1]["total_altitude_m"] == 2
    assert sites[-1]["profile"] is None and "ASSUMPTION" in sites[-1]["height_source"]
    assert baseline.ALTITUDE_M == 0.0


def fixture_profiles(tmp_path):
    entries = copy.deepcopy(baseline.load_catalogue(baseline.CATALOGUE))
    for path in production.HORIZON_DIR.glob("*_medium.json"):
        (tmp_path / path.name).write_bytes(path.read_bytes())
    return entries


@pytest.mark.parametrize("change", ["missing", "legacy", "coordinates", "site", "class", "negative_height", "nonfinite"])
def test_invalid_terrain_cannot_fall_back_to_zero(tmp_path, change):
    entries = fixture_profiles(tmp_path)
    path = tmp_path / "shackleton_rim_medium.json"
    doc = json.loads(path.read_text())
    if change == "missing":
        path.unlink()
    else:
        if change == "legacy":
            doc["format"] = 1
            del doc["ground_elevation_m"]
        elif change == "coordinates":
            doc["lat_deg"] += 0.001
        elif change == "site":
            doc["site_id"] = "other"
        elif change == "class":
            doc["lander_class"] = "small"
        elif change == "negative_height":
            doc["observer_height_m"] = -1
        else:
            doc["ground_elevation_m"] = float("nan")
        path.write_text(json.dumps(doc))
    with pytest.raises((ValueError, FileNotFoundError)):
        production.select_observers(entries, tmp_path, TIMES)


def test_negative_ground_and_query_precision_are_preserved(tmp_path):
    entries = fixture_profiles(tmp_path)
    source = next(s for s in entries if s["id"] == "shackleton_rim")
    path = tmp_path / "shackleton_rim_medium.json"
    doc = json.loads(path.read_text())
    source["lat_deg"] = doc["lat_deg"] = -89.779780004
    source["lon_deg_east"] = doc["lon_deg_east"] = -156.362024654
    doc["ground_elevation_m"] = -1500.1234567890123
    path.write_text(json.dumps(doc))
    site = production.select_observers(entries, tmp_path, TIMES)[0]
    lon, lat, alt = map(float, site["site_coord"].strip("'").split(","))
    assert (site["lon_deg_east"], site["lat_deg"], site["altitude_m"]) == (lon, lat, alt * 1000)
    assert site["total_altitude_m"] == doc["ground_elevation_m"] + 2
    assert site["total_altitude_m"] != site["altitude_m"] < 0
    assert site["source_lat_deg"] != site["lat_deg"]


def test_cached_comparison_uses_effective_inputs_and_records_rounding(tmp_path, monkeypatch):
    sites = observers()
    monkeypatch.setattr(hz, "CACHE_DIR", tmp_path)
    for site in sites:
        for body in baseline.BODIES:
            store_cache(site, body, tmp_path)
    calls = []

    def calculate(site, body, stamp):
        calls.append((site["id"], site["altitude_m"]))
        return {"az_deg": 359.9, "el_deg": 5.0, "angrad_deg": 0.5, "dist_km": 100000.0}

    result = production.compare_observers(sites, TIMES, calculate, offline=True)
    assert baseline.complete(result) and len(result["comparisons"]) == 80
    assert len(result["rounding_effects"]) == 80
    assert calls[:2] == [(sites[0]["id"], sites[0]["altitude_m"]), (sites[0]["id"], sites[0]["total_altitude_m"])]
    text = production.render_report(result)
    assert "original zero-altitude T1.9 baseline is unchanged" in text
    assert "Apollo 11 geometric assumption" in text and "query-rounded" in text
    assert "every observer is 0 m" not in text


def test_missing_or_wrong_altitude_cache_never_passes(tmp_path, monkeypatch):
    site = observers()[0]
    monkeypatch.setattr(hz, "CACHE_DIR", tmp_path)
    with pytest.raises(FileNotFoundError, match="production-height offline cache miss"):
        production.retrieve_reply(site, "sun", TIMES, True)
    path = store_cache(site, "sun", tmp_path)
    path.write_text(path.read_text().replace(site["site_coord"].strip("'"), "0,0,0"))
    with pytest.raises(ValueError, match="observer coordinates"):
        production.retrieve_reply(site, "sun", TIMES, True)


def test_cli_protects_baseline_report():
    before = hashlib.sha256(baseline.REPORT.read_bytes()).hexdigest()
    with pytest.raises(SystemExit):
        production.main(["--out", str(baseline.REPORT)])
    assert hashlib.sha256(baseline.REPORT.read_bytes()).hexdigest() == before


def test_cli_records_missing_inputs_as_incomplete(tmp_path, monkeypatch):
    def missing(*args, **kwargs):
        raise FileNotFoundError("required profile missing")
    monkeypatch.setattr(production, "run", missing)
    out = tmp_path / "separate.md"
    assert production.main(["--offline", "--out", str(out)]) == 2
    assert "INCOMPLETE" in out.read_text() and "required profile missing" in out.read_text()


def test_real_production_comparison_replays_when_kernels_and_its_caches_exist():
    from pipeline.kernel_check import EXPECTED_KERNELS, KERNEL_DIR
    if any(not (KERNEL_DIR / name).is_file() or (KERNEL_DIR / name).stat().st_size != size
           for name, size in EXPECTED_KERNELS.items()):
        pytest.skip("production-height replay requires the six local SPICE kernels")
    for site in observers():
        for body in baseline.BODIES:
            params = hz.build_params(body, site["lon_deg_east"], site["lat_deg"], site["altitude_m"] / 1000, list(TIMES))
            if not hz.cache_path(params, f"t19_production_medium_{site['id']}_{body}").exists():
                pytest.skip("production-height replay requires its separately named cached NASA replies")
    result = production.run(offline=True)
    assert baseline.complete(result) and len(result["comparisons"]) == 80
    assert not any(r["investigate"] for r in result["comparisons"])
