"""Prewarm the CeyNova backend before demos or cold starts (T5.9).

Usage:
    python -m pipeline.tools.prewarm --backend-url https://...
"""
from __future__ import annotations

import argparse
import json
import os
import pathlib
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Callable

ROOT = pathlib.Path(__file__).resolve().parents[2]
SITES_PATH = ROOT / "data" / "sites.json"


def default_fetch_json(url: str, timeout_s: float) -> tuple[int, dict]:
    req = urllib.request.Request(url, method="GET", headers={"Accept": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=timeout_s) as resp:
            body = json.loads(resp.read().decode("utf-8"))
            return resp.status, body
    except urllib.error.HTTPError as err:
        raw = err.read().decode("utf-8", errors="replace")
        try:
            body = json.loads(raw)
        except json.JSONDecodeError:
            body = {"error": raw}
        return err.code, body


def south_polar_sites(sites_path: pathlib.Path = SITES_PATH) -> list[dict]:
    sites = json.loads(sites_path.read_text(encoding="utf-8"))
    return [s for s in sites if float(s["lat_deg"]) <= -80.0]


def prewarm_backend(
    backend_url: str,
    sites: list[dict],
    height_m: float = 2.0,
    timeout_s: float = 15.0,
    fetch_json: Callable[[str, float], tuple[int, dict]] = default_fetch_json,
) -> dict:
    base = backend_url.rstrip("/")
    results = {"health": None, "horizons": [], "ok": False}

    health_status, health_body = fetch_json(f"{base}/health", timeout_s)
    results["health"] = {"status": health_status, "body": health_body}
    if health_status != 200:
        return results

    has_dem = bool(health_body.get("dem"))
    for site in sites:
        qs = urllib.parse.urlencode(
            {
                "lat": f"{float(site['lat_deg']):.5f}",
                "lon": f"{float(site['lon_deg_east']):.5f}",
                "height_m": f"{float(height_m):g}",
            }
        )
        t0 = time.monotonic()
        status, body = fetch_json(f"{base}/horizon?{qs}", timeout_s)
        dt_ms = round((time.monotonic() - t0) * 1000, 1)
        results["horizons"].append(
            {
                "site_id": site["id"],
                "status": status,
                "elapsed_ms": dt_ms,
                "error": body.get("error") if status != 200 else None,
            }
        )

    # Healthy /health counts as warmed when no DEM is mounted on a stub host; otherwise require all HTTP 200 or expected outside_dem.
    results["ok"] = (
        all(h["status"] in (200, 422) for h in results["horizons"])
        if has_dem
        else True
    )
    return results


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument(
        "--backend-url",
        default=os.environ.get("VITE_BACKEND_URL", "http://localhost:8000"),
        help="Backend base URL (defaults to VITE_BACKEND_URL or http://localhost:8000)",
    )
    ap.add_argument("--height-m", type=float, default=2.0)
    ap.add_argument("--timeout-s", type=float, default=15.0)
    ap.add_argument("--sites-path", type=pathlib.Path, default=SITES_PATH)
    args = ap.parse_args(argv)

    sites = south_polar_sites(args.sites_path)
    summary = prewarm_backend(args.backend_url, sites, height_m=args.height_m, timeout_s=args.timeout_s)
    print(json.dumps(summary, indent=2))
    return 0 if summary["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
