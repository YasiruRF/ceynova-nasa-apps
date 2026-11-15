"""Local terrain patches for the 60 m tier (T5.11): one small GeoTIFF per site, fed to the unchanged horizon engine.

    python -m pipeline.horizon.patches --sites tycho,apollo15    # writes data/dem/patches/<site>.tif (not committed)

Two sources, both in the MOON_ME frame of DE421 with heights relative to the 1737.4 km sphere (same family as the
polar LOLA DEMs, so no datum conversion; only SLDEM's km are turned into metres):

* **SLDEM2015** (LOLA + SELENE/Kaguya TC, 60°S-60°N; Barker et al. 2016, PGDA product 54) for sites between 55°S and 55°N.
  Raw PDS tiles at imbrium.mit.edu are read by HTTP range requests, row segment by row segment, so only the patch is
  fetched: 512 px/deg (59.2 m) within NEAR_KM of the site and 256 px/deg (118 m) out to FAR_KM. The two are resampled
  onto one grid in a stereographic projection centred on the site (cell 59.225 m, the 512 px/deg scale) with overviews
  for distant rays. Beyond NEAR_KM the true detail is therefore 118 m; the engine uses coarser overviews there anyway.
* **LDEM_60S_60MPP_ADJ** (LOLA, 60°S-90°S, PGDA product 90) for polar sites whose 150 km rays leave the 80°S DEMs.
  A window of the cloud-optimised GeoTIFF is read remotely (GDAL /vsicurl/) at its native 60 m in its own polar
  stereographic CRS.

Every patch carries tags naming its source, so the generator can record provenance.
"""
from __future__ import annotations

import argparse
import http.client
import json
import math
import os
import pathlib
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor

import numpy as np

ROOT = pathlib.Path(__file__).resolve().parent.parent.parent
PATCH_DIR = ROOT / "data" / "dem" / "patches"
SITES_PATH = ROOT / "data" / "sites.json"
R_M = 1_737_400.0
KM_PER_DEG = 2 * math.pi * R_M / 360.0 / 1000.0  # 30.32 km per degree on the 1737.4 km sphere

SLDEM_HOST = "imbrium.mit.edu"
SLDEM_DIR = "/EXTRAS/SLDEM2015/TILES/FLOAT_IMG/"
SLDEM_LAT_LIMIT = 60.0
NEAR_KM, FAR_KM = 30.0, 155.0  # 150 km rays plus a margin for the engine's window padding
CELL_M = 59.2252938  # SLDEM2015 512 px/deg MAP_SCALE (label), used as the patch cell size
THREADS = 16
LDEM60_URL = "https://pgda.gsfc.nasa.gov/data/LOLA_20mpp/LDEM_60S_60MPP_ADJ.TIF"


# ------------------------------------------------------------------ SLDEM2015 tile layout (from the PDS labels)
def _name_for(ppd: int, lo: int, hi: int, w: int, lon_w: int) -> str:
    if ppd == 256:
        tag = {(-60, 0): "60S_0S", (0, 60): "0N_60N"}[(lo, hi)]
    else:
        tag = {(-60, -30): "60S_30S", (-30, 0): "30S_00S", (0, 30): "00N_30N", (30, 60): "30N_60N"}[(lo, hi)]
    return f"SLDEM2015_{ppd}_{tag}_{w:03d}_{w + lon_w:03d}_FLOAT.IMG"


def tiles(ppd: int) -> list[dict]:
    if ppd == 512:
        bands, lon_w = [(-60, -30), (-30, 0), (0, 30), (30, 60)], 45
    elif ppd == 256:
        bands, lon_w = [(-60, 0), (0, 60)], 120
    else:
        raise ValueError("SLDEM2015 tiles exist at 512 and 256 px/deg")
    return [{"name": _name_for(ppd, lo, hi, w, lon_w), "lat_min": lo, "lat_max": hi, "lon_w": w, "lon_e": w + lon_w,
             "lines": (hi - lo) * ppd, "samples": lon_w * ppd} for lo, hi in bands for w in range(0, 360, lon_w)]


def plan_reads(ppd: int, lat0: float, lat1: float, lon0: float, lon1: float) -> list[tuple[dict, int, int, int, int]]:
    """Row/column ranges per tile covering the box [lat0, lat1] x [lon0, lon1] (lon 0-360 east, lon0 < lon1, may exceed 360).

    Returns (tile, line_first, line_last, sample_first, sample_last), inclusive, pixel-registered: line 0 is the tile's
    northern edge, sample 0 its western edge.
    """
    if lat0 < -SLDEM_LAT_LIMIT or lat1 > SLDEM_LAT_LIMIT:
        raise ValueError(f"box {lat0:.2f}..{lat1:.2f} leaves SLDEM2015's {SLDEM_LAT_LIMIT:g}S-{SLDEM_LAT_LIMIT:g}N coverage")
    out = []
    for shift in (0.0, -360.0, 360.0):
        a, b = lon0 + shift, lon1 + shift
        for t in tiles(ppd):
            la, lb = max(lat0, t["lat_min"]), min(lat1, t["lat_max"])
            oa, ob = max(a, t["lon_w"]), min(b, t["lon_e"])
            if la >= lb or oa >= ob:
                continue
            l_first = int(math.floor((t["lat_max"] - lb) * ppd))
            l_last = min(t["lines"] - 1, int(math.ceil((t["lat_max"] - la) * ppd)) - 1)
            s_first = int(math.floor((oa - t["lon_w"]) * ppd))
            s_last = min(t["samples"] - 1, int(math.ceil((ob - t["lon_w"]) * ppd)) - 1)
            out.append((t, l_first, l_last, s_first, s_last, shift))
    return out


class RangeReader:
    """Parallel HTTP range reads with one keep-alive connection per thread; retries each request a few times."""

    def __init__(self, host: str = SLDEM_HOST, threads: int = THREADS):
        self.host, self.threads, self._local = host, threads, threading.local()
        self.requests = 0
        self.bytes = 0

    def _conn(self):
        c = getattr(self._local, "c", None)
        if c is None:
            c = self._local.c = http.client.HTTPSConnection(self.host, timeout=60)
        return c

    def get(self, path: str, start: int, length: int) -> bytes:
        for attempt in range(5):
            try:
                c = self._conn()
                c.request("GET", path, headers={"Range": f"bytes={start}-{start + length - 1}", "User-Agent": "ceynova-pipeline"})
                r = c.getresponse()
                data = r.read()
                if r.status != 206 or len(data) != length:
                    raise IOError(f"HTTP {r.status}, {len(data)} of {length} bytes")
                self.requests += 1
                self.bytes += length
                return data
            except Exception:
                self._local.c = None
                if attempt == 4:
                    raise
                time.sleep(1.0 + attempt)
        raise AssertionError("unreachable")

    def rows(self, path: str, row_bytes: int, lines: range, col_byte0: int, ncols: int) -> np.ndarray:
        def one(i):
            return np.frombuffer(self.get(path, i * row_bytes + col_byte0, ncols * 4), dtype="<f4")
        with ThreadPoolExecutor(self.threads) as ex:
            return np.vstack(list(ex.map(one, lines)))


def fetch_box(reader: RangeReader, ppd: int, lat0: float, lat1: float, lon0: float, lon1: float) -> tuple[np.ndarray, float, float]:
    """Heights (m above 1737.4 km) on the ppd grid covering the box. Returns (array north-up, lat of row 0 top edge, lon of col 0 west edge)."""
    parts = plan_reads(ppd, lat0, lat1, lon0, lon1)
    top = max(t["lat_max"] - lf / ppd for t, lf, *_ in parts)
    bottom = min(t["lat_max"] - (ll + 1) / ppd for t, lf, ll, *_ in parts)
    west = min(t["lon_w"] + sf / ppd - sh for t, lf, ll, sf, sl, sh in parts)
    east = max(t["lon_w"] + (sl + 1) / ppd - sh for t, lf, ll, sf, sl, sh in parts)
    nrow, ncol = round((top - bottom) * ppd), round((east - west) * ppd)
    out = np.full((nrow, ncol), np.nan, dtype=np.float32)
    for t, lf, ll, sf, sl, sh in parts:
        block = reader.rows(SLDEM_DIR + t["name"], t["samples"] * 4, range(lf, ll + 1), sf * 4, sl - sf + 1)
        r0 = round((top - (t["lat_max"] - lf / ppd)) * ppd)
        c0 = round((t["lon_w"] + sf / ppd - sh - west) * ppd)
        out[r0:r0 + block.shape[0], c0:c0 + block.shape[1]] = block * 1000.0  # km -> m (label: UNIT = KILOMETER, OFFSET 1737.4)
    return out, top, west


def site_crs(lat: float, lon: float):
    from rasterio.crs import CRS
    return CRS.from_string(f"+proj=stere +lat_0={lat} +lon_0={lon} +k=1 +x_0=0 +y_0=0 +R={R_M:.0f} +units=m +no_defs")


def build_sldem_patch(site_id: str, lat: float, lon: float, out: pathlib.Path, reader: RangeReader | None = None) -> dict:
    import rasterio
    from rasterio.enums import Resampling
    from rasterio.transform import from_origin
    from rasterio.warp import reproject

    if abs(lat) + FAR_KM / KM_PER_DEG > SLDEM_LAT_LIMIT:
        raise ValueError(f"{site_id}: a {FAR_KM:g} km patch at {lat:.2f} leaves SLDEM2015's 60S-60N coverage")
    reader = reader or RangeReader()
    lon360 = lon % 360.0
    geo = "+proj=longlat +R=1737400 +no_defs"
    half = FAR_KM * 1000.0
    n = int(math.ceil(2 * half / CELL_M))
    dst_t = from_origin(-n * CELL_M / 2, n * CELL_M / 2, CELL_M, CELL_M)
    dst = np.full((n, n), np.nan, dtype=np.float32)
    for ppd, km in ((256, FAR_KM), (512, NEAR_KM)):
        dlat = km / KM_PER_DEG + 2.0 / ppd
        dlon = dlat / max(math.cos(math.radians(abs(lat) + dlat)), 0.05)
        arr, top, west = fetch_box(reader, ppd, lat - dlat, lat + dlat, lon360 - dlon, lon360 + dlon)
        src_t = from_origin(west, top, 1.0 / ppd, 1.0 / ppd)
        layer = np.full((n, n), np.nan, dtype=np.float32)
        reproject(arr, layer, src_transform=src_t, src_crs=geo, dst_transform=dst_t, dst_crs=site_crs(lat, lon),
                  resampling=Resampling.bilinear, src_nodata=np.nan, dst_nodata=np.nan)
        if ppd == 512:  # keep the 59 m data only inside NEAR_KM (a square), where it was fetched completely
            k = int(NEAR_KM * 1000.0 / CELL_M)
            c = n // 2
            sub = layer[c - k:c + k, c - k:c + k]
            dst[c - k:c + k, c - k:c + k] = np.where(np.isfinite(sub), sub, dst[c - k:c + k, c - k:c + k])
        else:
            dst[:] = layer
    tags = {"source": "SLDEM2015", "source_detail": f"512 px/deg within {NEAR_KM:g} km, 256 px/deg to {FAR_KM:g} km",
            "source_url": f"https://{SLDEM_HOST}{SLDEM_DIR}", "frame": "MOON_ME", "height_reference": "1737.4 km sphere",
            "cell_m": f"{CELL_M}", "site_id": site_id, "built_utc": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}
    _write(out, dst, dst_t, site_crs(lat, lon), tags)
    return {"requests": reader.requests, "bytes": reader.bytes, "nan_fraction": float(np.mean(~np.isfinite(dst)))}


def build_ldem60_patch(site_id: str, lat: float, lon: float, out: pathlib.Path) -> dict:
    import rasterio
    from rasterio.windows import from_bounds

    from pipeline.horizon import horizon as hz
    os.environ.setdefault("GDAL_DISABLE_READDIR_ON_OPEN", "EMPTY_DIR")
    os.environ.setdefault("CPL_VSIL_CURL_ALLOWED_EXTENSIONS", ".TIF")
    os.environ.setdefault("GDAL_HTTP_USERAGENT", "Mozilla/5.0")
    with rasterio.open(f"/vsicurl/{LDEM60_URL}") as ds:
        sx, sy = hz.project_lonlat(ds.crs, np.array([lon]), np.array([lat]))
        half = FAR_KM * 1000.0
        win = from_bounds(float(sx[0]) - half, float(sy[0]) - half, float(sx[0]) + half, float(sy[0]) + half, ds.transform).round_offsets().round_lengths()
        arr = ds.read(1, window=win).astype(np.float32)
        t = ds.window_transform(win)
        crs = ds.crs
    tags = {"source": "LDEM_60S_60MPP_ADJ", "source_detail": "LOLA 60 m, window read remotely (GDAL /vsicurl/)",
            "source_url": LDEM60_URL, "frame": "MOON_ME", "height_reference": "1737.4 km sphere", "cell_m": f"{t.a}",
            "site_id": site_id, "built_utc": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}
    _write(out, arr, t, crs, tags)
    return {"shape": arr.shape, "nan_fraction": float(np.mean(~np.isfinite(arr)))}


def _write(out: pathlib.Path, arr: np.ndarray, transform, crs, tags: dict) -> None:
    import rasterio
    from rasterio.enums import Resampling
    out.parent.mkdir(parents=True, exist_ok=True)
    tmp = out.with_suffix(".tmp.tif")
    with rasterio.open(tmp, "w", driver="GTiff", width=arr.shape[1], height=arr.shape[0], count=1, dtype="float32", crs=crs,
                       transform=transform, nodata=float("nan"), tiled=True, blockxsize=256, blockysize=256, compress="deflate") as ds:
        ds.write(arr, 1)
        ds.update_tags(**tags)
        ds.build_overviews([2, 4, 8, 16, 32], Resampling.average)
    os.replace(tmp, out)


def source_for(lat: float) -> str:
    """SLDEM2015 for 55S-55N (a 150 km patch stays inside its 60S-60N cover); the LOLA 60S DEM for the south polar ring."""
    if abs(lat) + FAR_KM / KM_PER_DEG <= SLDEM_LAT_LIMIT:
        return "SLDEM2015"
    if lat - FAR_KM / KM_PER_DEG >= -90.0 and lat + FAR_KM / KM_PER_DEG <= -60.0:
        return "LDEM_60S_60MPP_ADJ"
    raise ValueError(f"no 60 m source covers a {FAR_KM:g} km patch at latitude {lat:.2f}")


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--sites", required=True, help="comma-separated site ids from data/sites.json")
    ap.add_argument("--force", action="store_true", help="rebuild patches that already exist")
    a = ap.parse_args(argv)
    sites = {s["id"]: s for s in json.loads(SITES_PATH.read_text(encoding="utf-8"))}
    for sid in a.sites.split(","):
        s = sites[sid]
        out = PATCH_DIR / f"{sid}.tif"
        if out.exists() and not a.force:
            print(f"{sid}: exists, skipped")
            continue
        t0 = time.time()
        src = source_for(s["lat_deg"])
        info = (build_sldem_patch if src == "SLDEM2015" else build_ldem60_patch)(sid, s["lat_deg"], s["lon_deg_east"], out)
        print(f"{sid}: {src} patch in {time.time() - t0:.0f} s {info}", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
