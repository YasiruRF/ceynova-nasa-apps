from fastapi.testclient import TestClient

import main

client = TestClient(main.app)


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


def test_horizon_is_not_defined_yet():
    # Documents the stub: the real endpoint arrives with the horizon engine (T1.5).
    assert client.get("/horizon?lat=-89&lon=0").status_code == 404
