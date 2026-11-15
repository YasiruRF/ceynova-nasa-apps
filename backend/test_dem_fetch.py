"""Tests for backend/dem_fetch.py (T6.5): no network; a fake opener stands in for the server."""
import io

import pytest

import main

dem_fetch = main.dem_fetch
URL = "https://example.invalid/LDEM_80S_80MPP_ADJ.TIF"
BODY = bytes(range(256)) * 40  # 10,240 bytes


class FakeResponse(io.BytesIO):
    def __init__(self, data, status, length):
        super().__init__(data)
        self.status = status
        self.headers = {"Content-Length": str(length)} if length is not None else {}

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.close()


def fake_server(body=BODY, honour_range=True, truncate_to=None):
    seen = []

    def opener(req, timeout):
        rng = req.headers.get("Range")
        seen.append(rng)
        if rng and honour_range:
            start = int(rng.split("=")[1].rstrip("-"))
            part = body[start:]
            return FakeResponse(part[:truncate_to] if truncate_to else part, 206, len(part))
        return FakeResponse(body[:truncate_to] if truncate_to else body, 200, len(body))

    return opener, seen


@pytest.fixture(autouse=True)
def _clean_env(monkeypatch):
    for k in ("DEM_PATH", "DEM_URL", "DEM_BYTES"):
        monkeypatch.delenv(k, raising=False)


def test_target_is_dem_path_or_a_temp_file_named_after_the_url(monkeypatch, tmp_path):
    assert dem_fetch.target_path() is None
    monkeypatch.setenv("DEM_URL", URL)
    assert dem_fetch.target_path() == dem_fetch.DEFAULT_DIR / "LDEM_80S_80MPP_ADJ.TIF"
    monkeypatch.setenv("DEM_PATH", str(tmp_path / "x.tif"))
    assert dem_fetch.target_path() == tmp_path / "x.tif"


def test_download_writes_the_file_only_when_complete(tmp_path):
    opener, _ = fake_server()
    out = dem_fetch.download(URL, tmp_path / "d" / "dem.tif", want=len(BODY), opener=opener)
    assert out.read_bytes() == BODY
    assert not (tmp_path / "d" / "dem.tif.part").exists()


def test_a_short_download_is_refused_and_never_renamed(tmp_path):
    opener, _ = fake_server(truncate_to=1000)
    with pytest.raises(IOError, match="incomplete"):
        dem_fetch.download(URL, tmp_path / "dem.tif", opener=opener)
    assert not (tmp_path / "dem.tif").exists()
    assert (tmp_path / "dem.tif.part").stat().st_size == 1000


def test_a_wrong_expected_size_is_refused(tmp_path):
    opener, _ = fake_server()
    with pytest.raises(IOError, match="DEM_BYTES"):
        dem_fetch.download(URL, tmp_path / "dem.tif", want=len(BODY) + 1, opener=opener)
    assert not (tmp_path / "dem.tif").exists()


def test_a_partial_file_resumes_with_a_range_request(tmp_path):
    (tmp_path / "dem.tif.part").write_bytes(BODY[:4000])
    opener, seen = fake_server()
    dem_fetch.download(URL, tmp_path / "dem.tif", want=len(BODY), opener=opener)
    assert seen == ["bytes=4000-"]
    assert (tmp_path / "dem.tif").read_bytes() == BODY


def test_a_server_that_ignores_the_range_restarts_from_zero(tmp_path):
    (tmp_path / "dem.tif.part").write_bytes(b"junk" * 100)
    opener, _ = fake_server(honour_range=False)
    dem_fetch.download(URL, tmp_path / "dem.tif", want=len(BODY), opener=opener)
    assert (tmp_path / "dem.tif").read_bytes() == BODY


def test_ensure_dem_needs_no_download_when_the_file_exists(monkeypatch, tmp_path):
    dem = tmp_path / "dem.tif"
    dem.write_bytes(b"x")
    monkeypatch.setenv("DEM_PATH", str(dem))
    monkeypatch.setenv("DEM_URL", URL)
    monkeypatch.setattr(dem_fetch, "download", lambda *a, **k: pytest.fail("should not download"))
    assert dem_fetch.ensure_dem() == dem
    assert dem_fetch.start_background_fetch() is False


def test_no_background_fetch_without_dem_url(monkeypatch, tmp_path):
    monkeypatch.setenv("DEM_PATH", str(tmp_path / "missing.tif"))
    assert dem_fetch.start_background_fetch() is False
    assert "not configured" in dem_fetch.status()


def test_a_failed_background_fetch_is_reported_in_the_busy_reply(monkeypatch, tmp_path):
    monkeypatch.setenv("DEM_PATH", str(tmp_path / "missing.tif"))
    monkeypatch.setenv("DEM_URL", URL)

    def boom(*_a, **_k):
        raise IOError("network down")

    monkeypatch.setattr(dem_fetch, "download", boom)
    assert dem_fetch.start_background_fetch() is True
    dem_fetch._thread.join(5)
    r = main_client().get("/horizon?lat=-85&lon=10")
    assert r.status_code == 503 and r.json()["error"] == "busy"
    assert "download failed" in r.json()["detail"] and "network down" in r.json()["detail"]
    monkeypatch.setattr(dem_fetch, "_last_error", None)


def main_client():
    from fastapi.testclient import TestClient
    return TestClient(main.app)
