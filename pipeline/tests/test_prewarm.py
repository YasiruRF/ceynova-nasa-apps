"""Tests for pipeline/tools/prewarm.py (T5.9)."""
from pipeline.tools import prewarm


def test_south_polar_sites_reads_real_catalogue():
    sites = prewarm.south_polar_sites()
    ids = {s["id"] for s in sites}
    assert {"shackleton_rim", "peak_near_shackleton", "malapert_massif", "im2_mons_mouton", "im1_odysseus"} <= ids
    assert "apollo11" not in ids


def test_prewarm_backend_pings_health_and_warms_sites_when_dem_mounted():
    calls = []

    def stub_fetch(url: str, timeout_s: float):
        calls.append(url)
        if url.endswith("/health"):
            return 200, {"status": "ok", "dem": "LDEM_80S_80MPP_ADJ"}
        return 200, {"format": 2}

    sites = [
        {"id": "shackleton_rim", "lat_deg": -89.77978, "lon_deg_east": -156.36202},
        {"id": "im1_odysseus", "lat_deg": -80.13, "lon_deg_east": 1.44},
    ]
    summary = prewarm.prewarm_backend("https://api.example///", sites, height_m=2.0, fetch_json=stub_fetch)
    assert summary["ok"] is True
    assert calls[0] == "https://api.example/health"
    assert len(calls) == 3
    assert "lat=-89.77978" in calls[1]
    assert "height_m=2" in calls[1]


def test_prewarm_backend_returns_false_when_health_fails():
    def down(_url: str, _timeout_s: float):
        return 503, {"error": "unavailable"}

    summary = prewarm.prewarm_backend("http://localhost:8000", [{"id": "s", "lat_deg": -85.0, "lon_deg_east": 0.0}], fetch_json=down)
    assert summary["ok"] is False
    assert summary["horizons"] == []
