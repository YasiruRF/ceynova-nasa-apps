"""T1.9 tests: synthetic values, no live NASA requests. Real-kernel test skips in CI."""
import datetime as dt
import json
from dataclasses import replace

import pytest

from pipeline import horizons as hz
from pipeline.validation import horizons_compare as hc

TIMES = (dt.datetime(2026, 11, 14, 12, tzinfo=hc.UTC), dt.datetime(2026, 11, 21, 12, tzinfo=hc.UTC))


@pytest.fixture(autouse=True)
def forbid_live_requests(monkeypatch):
    def forbidden(*args, **kwargs):
        pytest.fail("offline tests must not make live NASA requests")
    monkeypatch.setattr(hz.urllib.request, "urlopen", forbidden)


def synthetic_entry(sid="shackleton_rim"):
    return {"id": sid, "name": "Synthetic test site", "lat_deg": -85.0, "lon_deg_east": 20.0,
            "coord_kind": "representative", "coord_source": "https://example.invalid/synthetic",
            "coord_note": "Clearly synthetic fixture, not NASA data.", "verified": False, "frame": "MOON_ME"}


def selected(sid="shackleton_rim"):
    return hc.select_sites([synthetic_entry(sid)], [sid])[0]


def synthetic_raw(site, body="sun", times=TIMES):
    """Deliberately synthetic full reply; all numeric outputs are made up."""
    params = hz.build_params(body, site["lon_deg_east"], site["lat_deg"], 0, list(times))
    lines = ["SYNTHETIC FIXTURE - NOT NASA DATA",
             f"Target body name: {body} ({hz.BODY_IDS[body]}) {{source: SYNTHETIC}}",
             "Center body name: Moon (301)",
             "Center geodetic: " + params["SITE_COORD"].strip("'") + " {E-lon(deg),Lat(deg),Alt(km)}",
             "Center pole/equ: MEAN_ME (high precision) {East-longitude positive}",
             "Center radii: 1737.4, 1737.4, 1737.4 km {Equator_a, b, pole_c}",
             "Target radii: 695700, 695700, 695700 km {Equator_a, b, pole_c}",
             "Atmos refraction: NO (AIRLESS)",
             "Date__(UT)__HR:MN:SC.fff Azi____(a-app)___Elev Ang-diam delta deldot", "$$SOE"]
    for stamp in times:
        month = next(name for name, number in hc.MONTHS.items() if number == stamp.month)
        tag = f"{stamp.year}-{month}-{stamp.day:02d} {stamp:%H:%M:%S}.000"
        lines.append(f" {tag} *i 359.900000 5.000000 3600.000 1.0000000000E+05 0.0000000")
    return "\n".join(lines + ["$$EOE", ""])


def synthetic_sky(site, body, stamp):
    return {"az_deg": 359.9, "el_deg": 5.0, "angrad_deg": 0.5, "dist_km": 100000.0}


def store_reply(site, body, directory, times=TIMES, label=None):
    params = hz.build_params(body, site["lon_deg_east"], site["lat_deg"], site["altitude_m"] / 1000, list(times))
    path = hz.cache_path(params, label or f"t19_{site['id']}_{body}")
    directory.mkdir(parents=True, exist_ok=True)
    path.write_text(synthetic_raw(site, body, times), encoding="utf-8")
    return path


def synthetic_run(monkeypatch, tmp_path):
    monkeypatch.setattr(hz, "CACHE_DIR", tmp_path / "cache")
    entries = [synthetic_entry(sid) for sid in hc.REQUIRED_SITE_IDS]
    sites = hc.select_sites(entries)
    for site in sites:
        for body in hc.BODIES:
            store_reply(site, body, hz.CACHE_DIR)
    return hc.compare_sites(sites, TIMES, 0.05, synthetic_sky, offline=True)


def test_required_selection_uses_ids_and_ignores_unselected_sites():
    entries = [synthetic_entry(sid) for sid in reversed(hc.REQUIRED_SITE_IDS)] + [synthetic_entry("extra")]
    sites = hc.select_sites(entries)
    assert tuple(s["id"] for s in sites) == hc.REQUIRED_SITE_IDS
    assert all(s["altitude_m"] == 0 for s in sites)
    assert "altitude_m" not in entries[0]  # never mutate catalogue records


def test_another_fixed_site_uses_the_same_selection_and_algorithm():
    site = selected("another_fixed_site")
    assert site["id"] == "another_fixed_site"
    assert len(hc.compare_case(site, "sun", TIMES[0], synthetic_sky(None, None, None),
                               hz.parse_observer_table(synthetic_raw(site))[0], 0.05)) == 4


def test_missing_and_duplicate_required_sites_are_rejected():
    with pytest.raises(ValueError, match="missing required sites"):
        hc.select_sites([synthetic_entry()])
    with pytest.raises(ValueError, match="duplicate catalogue"):
        hc.select_sites([synthetic_entry(), synthetic_entry()])
    with pytest.raises(ValueError, match="unique"):
        hc.select_sites([synthetic_entry()], ["shackleton_rim", "shackleton_rim"])


@pytest.mark.parametrize("field,value", [
    ("lat_deg", None), ("lat_deg", True), ("lat_deg", float("nan")), ("lat_deg", 90),
    ("lon_deg_east", float("inf")), ("lon_deg_east", 181), ("frame", "J2000"),
    ("coord_source", ""), ("coord_note", None), ("verified", "false"), ("coord_kind", "unknown"),
])
def test_invalid_site_inputs_are_rejected(field, value):
    entry = {**synthetic_entry(), field: value}
    with pytest.raises(ValueError):
        hc.select_sites([entry], [entry["id"]])


@pytest.mark.parametrize("payload", [{}, [], [None], [{"id": "../escape"}], [synthetic_entry(), synthetic_entry()]])
def test_invalid_catalogue_structure_is_rejected(tmp_path, payload):
    path = tmp_path / "sites.json"
    path.write_text(json.dumps(payload), encoding="utf-8")
    with pytest.raises(ValueError):
        hc.load_catalogue(path)


def test_committed_catalogue_is_usable_without_treating_coordinates_as_verified():
    sites = hc.select_sites(hc.load_catalogue(hc.CATALOGUE))
    assert len(sites) == 5
    assert all(s["altitude_m"] == 0.0 for s in sites)
    assert all(isinstance(s["verified"], bool) for s in sites)


def test_timezone_offsets_normalize_to_same_utc_and_sorted_order():
    local = TIMES[0].astimezone(dt.timezone(dt.timedelta(hours=5, minutes=30)))
    assert hc.normalize_times([TIMES[1], local]) == TIMES


@pytest.mark.parametrize("times", [[], [TIMES[0]], [TIMES[0], TIMES[0]],
    [TIMES[0].replace(tzinfo=None), TIMES[1]], [TIMES[0].replace(microsecond=1), TIMES[1]],
    [TIMES[0].replace(year=1961), TIMES[1]]])
def test_bad_timestamp_configuration_is_rejected(times):
    with pytest.raises(ValueError):
        hc.normalize_times(times)


def test_response_rows_are_matched_by_time_even_when_reordered():
    raw = synthetic_raw(selected(), times=tuple(reversed(TIMES)))
    matched = hc.match_rows(raw, TIMES)
    assert set(matched) == set(TIMES)


@pytest.mark.parametrize("times", [(TIMES[0],), (TIMES[0], TIMES[0]),
                                  (TIMES[0], TIMES[1] + dt.timedelta(seconds=1))])
def test_missing_duplicate_and_unexpected_response_timestamps_are_rejected(times):
    with pytest.raises(ValueError, match="timestamp"):
        hc.match_rows(synthetic_raw(selected(), times=times), TIMES)


@pytest.mark.parametrize("raw", ["API error", "$$SOE\n$$EOE", "$$SOE\ngarbage\n$$EOE",
    "$$SOE\n2026-Nov-14 12:00:00.000 1e999 5 3600 100000 0\n$$EOE"])
def test_malformed_or_nonfinite_horizons_rows_fail(raw):
    with pytest.raises(ValueError):
        hc.match_rows(raw, TIMES)


def test_a_second_ephemeris_block_cannot_be_silently_ignored():
    raw = synthetic_raw(selected())
    with pytest.raises(ValueError, match="exactly one"):
        hc.match_rows(raw + raw, TIMES)


@pytest.mark.parametrize("key,value", [("az_deg", 361), ("el_deg", -91), ("angrad_deg", 0), ("dist_km", -1)])
def test_nonphysical_spice_values_are_not_a_successful_comparison(key, value):
    reference = hz.parse_observer_table(synthetic_raw(selected()))[0]
    sky = {**synthetic_sky(None, None, None), key: value}
    with pytest.raises(ValueError, match="out-of-range"):
        hc.compare_case(selected(), "sun", TIMES[0], sky, reference, 0.05)


def test_azimuth_wraparound_radius_conversion_and_signed_range():
    site = selected()
    reference = hz.parse_observer_table(synthetic_raw(site))[0]
    sky = {"az_deg": 0.1, "el_deg": 4.9, "angrad_deg": 0.4, "dist_km": 99999.0}
    rows = {r["quantity"]: r for r in hc.compare_case(site, "sun", TIMES[0], sky, reference, 0.05)}
    assert rows["azimuth"]["difference"] == pytest.approx(0.2)
    assert hc.angle_difference(359.9, 0.1) == pytest.approx(-0.2)
    assert rows["angular radius"]["horizons"] == pytest.approx(0.5)
    assert rows["range"]["difference"] == -1
    assert rows["elevation"]["investigate"]
    assert not rows["angular radius"]["investigate"]  # no invented threshold
    assert not rows["range"]["investigate"]


def test_g1_threshold_uses_strict_exceedance_and_spice_must_be_finite():
    site = selected()
    reference = replace(hz.parse_observer_table(synthetic_raw(site))[0], el_deg=0)
    sky = {**synthetic_sky(None, None, None), "el_deg": 0.05}
    assert not hc.compare_case(site, "sun", TIMES[0], sky, reference, 0.05)[1]["investigate"]
    with pytest.raises(ValueError, match="finite"):
        hc.compare_case(site, "sun", TIMES[0], {**sky, "dist_km": float("nan")}, reference, 0.05)


@pytest.mark.parametrize("before,after", [
    ("sun (10)", "Earth (399)"), ("Moon (301)", "Earth (399)"),
    ("MEAN_ME", "J2000"), ("NO (AIRLESS)", "YES"),
    ("20.00000000,-85.00000000,0.000000", "21.00000000,-85.00000000,0.000000"),
    ("Ang-diam", "Other"), ("Target radii:", "Removed:"),
])
def test_wrong_or_incomplete_response_metadata_is_rejected(before, after):
    site = selected()
    raw = synthetic_raw(site).replace(before, after)
    params = hz.build_params("sun", site["lon_deg_east"], site["lat_deg"], 0, list(TIMES))
    with pytest.raises(ValueError):
        hc.validate_headers(raw, params, "sun")


def test_observer_header_accepts_east_longitude_wrap_and_print_rounding():
    site = selected()
    site["lon_deg_east"] = -156.36202465
    raw = synthetic_raw(site).replace("-156.36202465,-85.00000000,0.000000", "203.6379754,-85.000000,0.00000")
    params = hz.build_params("sun", site["lon_deg_east"], site["lat_deg"], 0, list(TIMES))
    assert hc.validate_headers(raw, params, "sun")["Center geodetic"].startswith("203.")


def test_observer_header_accepts_apollo_fraction_and_near_zero_altitude_notation():
    site = {**selected(), "lat_deg": 0.67416, "lon_deg_east": 23.47314}
    raw = synthetic_raw(site).replace("23.47314000,0.67416000,0.000000", "23.47314, .67416, -4.31358E-13")
    params = hz.build_params("sun", site["lon_deg_east"], site["lat_deg"], 0, list(TIMES))
    assert "-4.31358E-13" in hc.validate_headers(raw, params, "sun")["Center geodetic"]


@pytest.mark.parametrize("altitude", ["NaN", "Infinity", "not-a-number", "0.001000"])
def test_nonfinite_malformed_or_wrong_observer_altitude_is_rejected(altitude):
    site = selected()
    raw = synthetic_raw(site).replace("20.00000000,-85.00000000,0.000000", f"20.00000000,-85.00000000,{altitude}")
    params = hz.build_params("sun", 20, -85, 0, list(TIMES))
    with pytest.raises(ValueError):
        hc.validate_headers(raw, params, "sun")


def test_offline_cache_miss_never_calls_the_client_fetch(monkeypatch, tmp_path):
    monkeypatch.setattr(hz, "CACHE_DIR", tmp_path)
    monkeypatch.setattr(hz, "fetch", lambda *a: pytest.fail("offline cache miss must not fetch"))
    with pytest.raises(FileNotFoundError, match="offline cache miss"):
        hc.retrieve_reply(selected(), "sun", TIMES, offline=True)


def test_existing_client_batches_both_timestamps_and_saves_reply(monkeypatch, tmp_path):
    monkeypatch.setattr(hz, "CACHE_DIR", tmp_path)
    calls = []
    site = selected()

    def fake_fetch(params, label):
        calls.append(params)
        path = hz.cache_path(params, label)
        path.write_text(synthetic_raw(site), encoding="utf-8")
        return path.read_text(encoding="utf-8")

    monkeypatch.setattr(hz, "fetch", fake_fetch)
    first = hc.retrieve_reply(site, "sun", TIMES, offline=False)
    second = hc.retrieve_reply(site, "sun", TIMES, offline=True)
    assert len(calls) == 1
    assert len(calls[0]["TLIST"].strip("'").split()) == 2
    assert first == second


def test_matching_query_cache_is_reused_across_labels(monkeypatch, tmp_path):
    monkeypatch.setattr(hz, "CACHE_DIR", tmp_path)
    site = selected()
    path = store_reply(site, "sun", tmp_path, label="earlier_task_sun")
    raw, provenance = hc.retrieve_reply(site, "sun", TIMES, offline=True)
    assert provenance["cache"] == path.name
    assert "SYNTHETIC" in raw


def test_full_offline_algorithm_and_report_are_complete_and_deterministic(monkeypatch, tmp_path):
    result = synthetic_run(monkeypatch, tmp_path)
    assert hc.complete(result)
    assert len(result["comparisons"]) == 80
    assert len(result["responses"]) == 10
    text = hc.render_report(result)
    assert text == hc.render_report(result)
    assert "**COMPLETE.**" in text
    assert "80 quantity comparisons" in text
    assert "Assumption (approved)" in text
    assert "0 m above the 1737.4 km reference sphere" in text
    assert "6378.137" in text and "6371" in text
    assert "SHA-256" in text and "SYNTHETIC" in text
    assert all(sid in text for sid in hc.REQUIRED_SITE_IDS)
    assert "| Site | UTC | Body | Quantity | Unit | SPICE | Horizons | Difference |" in text


def test_discrepancies_are_reported_without_changing_the_values(monkeypatch, tmp_path):
    result = synthetic_run(monkeypatch, tmp_path)
    sites = result["sites"]

    def offset_sky(*args):
        return {**synthetic_sky(*args), "el_deg": 5.1}

    result = hc.compare_sites(sites, TIMES, 0.05, offset_sky, offline=True)
    text = hc.render_report(result)
    assert "INVESTIGATION REQUIRED" in text
    assert "Cause unresolved" in text
    assert sum(r["investigate"] for r in result["comparisons"]) == 20
    assert all(r["spice"] == 5.1 for r in result["comparisons"] if r["quantity"] == "elevation")


def test_failed_case_marks_partial_report_incomplete(monkeypatch, tmp_path):
    result = synthetic_run(monkeypatch, tmp_path)
    site = result["sites"][0]
    path = hz.cache_path(hz.build_params("earth", site["lon_deg_east"], site["lat_deg"], 0, list(TIMES)),
                         f"t19_{site['id']}_earth")
    path.write_text("malformed cached response", encoding="utf-8")
    result = hc.compare_sites(result["sites"], TIMES, 0.05, synthetic_sky, offline=True)
    assert not hc.complete(result)
    assert len(result["comparisons"]) == 72
    assert "**INCOMPLETE.**" in hc.render_report(result)
    assert "shackleton_rim/earth" in result["errors"][0]


def test_completeness_rejects_a_duplicate_or_missing_comparison(monkeypatch, tmp_path):
    result = synthetic_run(monkeypatch, tmp_path)
    result["comparisons"][-1] = result["comparisons"][0]
    assert not hc.complete(result)


@pytest.mark.parametrize("status,code", [("complete", 0), ("flagged", 1), ("incomplete", 2)])
def test_cli_exit_status_and_generated_report(monkeypatch, tmp_path, status, code):
    result = synthetic_run(monkeypatch, tmp_path)
    if status == "flagged":
        result["comparisons"][0]["investigate"] = True
    elif status == "incomplete":
        result["errors"].append("synthetic missing case")
    monkeypatch.setattr(hc, "run", lambda *a, **k: result)
    out = tmp_path / "report.md"
    assert hc.main(["--out", str(out), "--offline"]) == code
    assert out.is_file()


def test_cli_failure_replaces_stale_success_with_explicit_incomplete_report(tmp_path):
    out = tmp_path / "report.md"
    out.write_text("OLD SUCCESS", encoding="utf-8")
    assert hc.main(["--catalogue", str(tmp_path / "missing.json"), "--out", str(out)]) == 2
    assert "INCOMPLETE" in out.read_text(encoding="utf-8")
    assert "OLD SUCCESS" not in out.read_text(encoding="utf-8")


def test_real_kernel_geometry_and_offline_harness(monkeypatch, tmp_path):
    """No NASA requests: compare real SPICE with synthetic replies, NOT a validation pass."""
    pytest.importorskip("spiceypy", reason="real-kernel test needs existing pipeline requirements")
    pytest.importorskip("rasterio", reason="T1.2 adapter imports rasterio")
    from pipeline import first_result as fr
    from pipeline.kernel_check import EXPECTED_KERNELS, KERNEL_DIR
    if not all((KERNEL_DIR / name).is_file() for name in EXPECTED_KERNELS):
        pytest.skip("real-kernel test needs the six downloaded SPICE kernels")
    monkeypatch.setattr(hz, "CACHE_DIR", tmp_path / "cache")
    sites = hc.select_sites(hc.load_catalogue(hc.CATALOGUE))
    for site in sites:
        for body in hc.BODIES:
            store_reply(site, body, hz.CACHE_DIR, tuple(fr.UTC_TIMES))
    result = hc.run(offline=True)
    assert hc.complete(result)
    assert len(result["comparisons"]) == 80
    assert len(result["kernels"]) == 6
    assert result["threshold_deg"] == fr.THRESHOLD_DEG
    assert result["times"] == tuple(fr.UTC_TIMES)
    assert any(r["investigate"] for r in result["comparisons"])  # fake reference is deliberately wrong


def test_real_five_site_comparison_with_saved_nasa_replies():
    """Scientific regression check; never substitutes synthetic or live replies."""
    pytest.importorskip("spiceypy", reason="real-data test needs pipeline requirements")
    pytest.importorskip("rasterio", reason="T1.2 adapter imports rasterio")
    from pipeline import first_result as fr
    from pipeline.kernel_check import EXPECTED_KERNELS, KERNEL_DIR
    if not all((KERNEL_DIR / name).is_file() for name in EXPECTED_KERNELS):
        pytest.skip("scientific validation needs the six local SPICE kernels")
    sites = hc.select_sites(hc.load_catalogue(hc.CATALOGUE))
    for site in sites:
        for body in hc.BODIES:
            params = hz.build_params(body, site["lon_deg_east"], site["lat_deg"], 0, fr.UTC_TIMES)
            digest = hz.cache_path(params, "unused").stem.rsplit("_", 1)[1]
            if not list(hz.CACHE_DIR.glob(f"*_{digest}.txt")):
                pytest.skip("scientific validation needs all ten saved NASA replies")
    result = hc.run(offline=True)
    assert hc.complete(result)
    assert len(result["comparisons"]) == 80
    assert not any(row["investigate"] for row in result["comparisons"])


def test_outside_kernel_coverage_fails_before_any_horizons_request(monkeypatch):
    pytest.importorskip("spiceypy", reason="coverage check needs pipeline requirements")
    pytest.importorskip("rasterio", reason="T1.2 adapter imports rasterio")
    from pipeline.kernel_check import EXPECTED_KERNELS, KERNEL_DIR
    if not all((KERNEL_DIR / name).is_file() for name in EXPECTED_KERNELS):
        pytest.skip("coverage check needs the six local SPICE kernels")
    monkeypatch.setattr(hc, "retrieve_reply", lambda *a: pytest.fail("must fail before retrieving replies"))
    with pytest.raises(RuntimeError, match="SPICE calculation failed"):
        hc.run(times=tuple(t.replace(year=2200) for t in TIMES))
