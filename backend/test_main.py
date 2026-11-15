from types import SimpleNamespace
import numpy as np
import pytest
from fastapi.testclient import TestClient

import main
from pipeline.horizon.profile import FORMAT_VERSION, build_profile, validate_profile

client = TestClient(main.app)


@pytest.fixture(autouse=True)
def _clear_horizon_cache():
    main._cached_horizon.cache_clear()
    yield
    main._cached_horizon.cache_clear()


def test_health_returns_ok_and_contract_keys():
    r = client.get("/health")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "ok"
    assert set(body) == {"status", "dem"}  # exactly the keys in CONTRACTS.md section 5


def test_health_reports_no_dem_when_path_unset(monkeypatch):
    monkeypatch.delenv("DEM_PATH", raising=False)
    assert client.get("/health").json()["dem"] is None


def test_health_reports_dem_name_when_file_exists(monkeypatch, tmp_path):
    dem = tmp_path / "LDEM_80S_80MPP_ADJ.TIF"
    dem.write_bytes(b"x")
    monkeypatch.setenv("DEM_PATH", str(dem))
    assert client.get("/health").json()["dem"] == "LDEM_80S_80MPP_ADJ"


def test_cors_allows_the_local_dev_origin():
    r = client.get("/health", headers={"Origin": "http://localhost:5173"})
    assert r.headers.get("access-control-allow-origin") == "http://localhost:5173"


def test_cors_blocks_other_origins():
    r = client.get("/health", headers={"Origin": "https://evil.example"})
    assert "access-control-allow-origin" not in r.headers


def test_allowed_origins_parsing(monkeypatch):
    monkeypatch.setenv("ALLOWED_ORIGINS", " https://a.vercel.app/ , http://localhost:5173 ,, ")
    assert main.allowed_origins() == ["https://a.vercel.app", "http://localhost:5173"]


@pytest.mark.parametrize(
    "query",
    [
        "",
        "lat=-85",
        "lon=0",
        "lat=abc&lon=0",
        "lat=nan&lon=0",
        "lat=-95&lon=0",
        "lat=-85&lon=200",
        "lat=-85&lon=0&height_m=-1",
        "lat=-85&lon=0&max_range_km=0",
        "lat=-85&lon=0&az_step_deg=0.7",
    ],
)
def test_horizon_rejects_bad_parameters_with_400(query):
    r = client.get(f"/horizon?{query}" if query else "/horizon")
    assert r.status_code == 400
    body = r.json()
    assert body["error"] == "bad_parameters"
    assert isinstance(body["detail"], str) and body["detail"]


def test_horizon_returns_422_outside_dem_beyond_coverage():
    r = client.get("/horizon?lat=75.0&lon=177.589")
    assert r.status_code == 422
    assert r.json()["error"] == "outside_dem"


def test_horizon_uses_60m_patch_for_mid_latitude(monkeypatch, tmp_path):
    patch = tmp_path / "patch_+26.1322_+3.6339.tif"
    patch.write_bytes(b"synthetic")
    monkeypatch.setattr(main, "_ensure_patch", lambda _lat, _lon: (patch, "SLDEM2015"))
    monkeypatch.setattr(
        main,
        "_run_engine",
        lambda _dem, lat_r, lon_r, h, rng, step, product=None: {
            "format": FORMAT_VERSION,
            "lat_deg": lat_r,
            "lon_deg_east": lon_r,
            "observer_height_m": h,
            "resolution_m": 59.225,
            "dem": {"product": product, "resolution_m": 59.225},
        },
    )
    r = client.get("/horizon?lat=26.1322&lon=3.6339")
    assert r.status_code == 200
    assert r.json()["dem"]["product"] == "SLDEM2015"


def test_horizon_returns_503_busy_when_dem_missing(monkeypatch, tmp_path):
    monkeypatch.delenv("DEM_PATH", raising=False)
    r = client.get("/horizon?lat=-85.0&lon=10.0")
    assert r.status_code == 503
    assert r.json()["error"] == "busy"

    monkeypatch.setenv("DEM_PATH", str(tmp_path / "missing.tif"))
    r2 = client.get("/horizon?lat=-85.0&lon=10.0")
    assert r2.status_code == 503
    assert r2.json()["error"] == "busy"


def test_horizon_returns_format_2_profile_and_caches_by_rounded_coords_and_height(monkeypatch, tmp_path):
    dem = tmp_path / "LDEM_80S_80MPP_ADJ.TIF"
    dem.write_bytes(b"synthetic")
    monkeypatch.setenv("DEM_PATH", str(dem))

    calls = []

    def fake_run_engine(dem_file, lat_r, lon_r, height_m, max_range_km, az_step_deg, _dem_product_override=None):
        calls.append((dem_file, lat_r, lon_r, height_m, max_range_km, az_step_deg))
        n = round(360.0 / az_step_deg)
        result = SimpleNamespace(
            site_height_m=-312.5,
            observer_height_m=height_m,
            lat_deg=lat_r,
            lon_deg_east=lon_r,
            az_step_deg=az_step_deg,
            n=n,
            elevation_deg=np.linspace(-1.5, 1.5, n),
            valid=np.ones(n, dtype=np.uint8),
            partial=False,
            max_range_km=max_range_km,
            dem_resolution_m=80.0,
        )
        doc = build_profile(
            result,
            site_id=f"custom_{lat_r:+.4f}_{lon_r:+.4f}",
            lander_class="medium",
            dem_product="LDEM_80S_80MPP_ADJ",
            dem_retrieved="2026-11-14",
        )
        doc["resolution_m"] = doc["dem"]["resolution_m"]
        return doc

    monkeypatch.setattr(main, "_run_engine", fake_run_engine)

    r1 = client.get("/horizon?lat=-85.40001&lon=30.00002&height_m=2")
    assert r1.status_code == 200
    body = r1.json()
    assert body["format"] == FORMAT_VERSION == 2
    assert body["lat_deg"] == -85.4
    assert body["lon_deg_east"] == 30.0
    assert body["ground_elevation_m"] == -312.5
    assert body["observer_height_m"] == 2.0
    assert body["resolution_m"] == 80.0
    assert body["valid"] == [1] * 720
    assert body["partial"] is False
    # Core CONTRACTS §4 validator passes once the extra top-level resolution_m field is stripped.
    contract_doc = {k: v for k, v in body.items() if k != "resolution_m"}
    assert validate_profile(contract_doc) == []

    # Coordinate within 1e-4 rounding hits the LRU cache without re-running the engine.
    r2 = client.get("/horizon?lat=-85.40004&lon=29.99998&height_m=2")
    assert r2.status_code == 200
    assert len(calls) == 1

    # Different height_m misses cache and computes with the new height.
    r3 = client.get("/horizon?lat=-85.40001&lon=30.00002&height_m=5")
    assert r3.status_code == 200
    assert r3.json()["observer_height_m"] == 5.0
    assert len(calls) == 2


def test_horizon_maps_engine_outside_dem_to_422(monkeypatch, tmp_path):
    dem = tmp_path / "LDEM_80S_80MPP_ADJ.TIF"
    dem.write_bytes(b"synthetic")
    monkeypatch.setenv("DEM_PATH", str(dem))

    class OutsideDem(Exception):
        pass

    def fake_outside(*_args):
        raise OutsideDem("ray left the DEM before first sample")

    monkeypatch.setattr(main, "_run_engine", fake_outside)
    r = client.get("/horizon?lat=-80.0&lon=0.0")
    assert r.status_code == 422
    assert r.json()["error"] == "outside_dem"


# ------------------------------------------------------------------ lander class label (T6.5)
def test_lander_class_follows_the_requested_height():
    heights = main.class_heights()
    assert set(heights) == {"small", "medium", "large"}
    for cid, h in heights.items():
        assert main.lander_class_for_height(h) == cid
    assert main.lander_class_for_height(3.3) == main.FALLBACK_LANDER_CLASS  # format 2 has no custom class


def test_real_engine_reply_carries_the_class_of_the_requested_height(monkeypatch, tmp_path):
    """End to end through the real engine on a small synthetic polar GeoTIFF: height 1.5 m is labelled small, 5 m large."""
    rasterio = pytest.importorskip("rasterio")
    pytest.importorskip("numba")
    from rasterio.crs import CRS
    from rasterio.transform import from_origin

    crs = CRS.from_string("+proj=stere +lat_0=-90 +lat_ts=-90 +lon_0=0 +x_0=0 +y_0=0 +R=1737400 +units=m +no_defs")
    z = np.random.default_rng(1).normal(0, 20, size=(400, 400)).astype("float32")
    dem = tmp_path / "LDEM_SYNTH_500M.TIF"
    with rasterio.open(dem, "w", driver="GTiff", width=400, height=400, count=1, dtype="float32", crs=crs,
                       transform=from_origin(-100_000.0, 100_000.0, 500.0, 500.0), nodata=float("nan")) as ds:
        ds.write(z, 1)
    monkeypatch.setenv("DEM_PATH", str(dem))
    for h, cid in ((1.5, "small"), (5.0, "large")):
        r = client.get(f"/horizon?lat=-89.5&lon=0&height_m={h}&max_range_km=20")
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["lander_class"] == cid and body["observer_height_m"] == h
        assert body["resolution_m"] == 500.0 and sum(body["valid"]) == 720
