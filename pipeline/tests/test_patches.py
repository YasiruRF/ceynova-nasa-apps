"""Tests for pipeline/horizon/patches.py (T5.11) with a fake range reader: no network, no downloaded data."""
from __future__ import annotations

import math
import re

import numpy as np
import pytest

from pipeline.horizon import patches as pt


def test_tile_names_and_sizes_follow_the_server_listing():
    t512, t256 = pt.tiles(512), pt.tiles(256)
    assert len(t512) == 32 and len(t256) == 6  # 38 files on imbrium.mit.edu, checked 2026-11-15
    names = {t["name"] for t in t512 + t256}
    assert "SLDEM2015_512_00N_30N_000_045_FLOAT.IMG" in names and "SLDEM2015_512_30S_00S_315_360_FLOAT.IMG" in names
    assert "SLDEM2015_256_60S_0S_120_240_FLOAT.IMG" in names and "SLDEM2015_256_0N_60N_240_360_FLOAT.IMG" in names
    first = next(t for t in t512 if t["name"].startswith("SLDEM2015_512_00N_30N_000_045"))
    assert (first["lines"], first["samples"]) == (15360, 23040)  # the label: LINES 15360, LINE_SAMPLES 23040
    assert first["lines"] * first["samples"] * 4 == 1_415_577_600  # file size on the server


def test_plan_reads_covers_the_box_with_inclusive_rows_and_columns():
    parts = pt.plan_reads(512, 10.0, 11.0, 20.0, 21.0)
    assert len(parts) == 1
    t, lf, ll, sf, sl, shift = parts[0]
    assert t["name"].startswith("SLDEM2015_512_00N_30N_000_045") and shift == 0.0
    assert (lf, ll) == ((30 - 11) * 512, (30 - 10) * 512 - 1)
    assert (sf, sl) == (20 * 512, 21 * 512 - 1)


def test_plan_reads_splits_across_tile_edges_and_the_zero_meridian():
    parts = pt.plan_reads(256, -1.0, 1.0, 359.0, 361.0)
    names = sorted(p[0]["name"] for p in parts)
    assert len(parts) == 4  # north and south of the equator, east and west of 0 degrees
    assert any("_240_360_" in n for n in names) and any("_000_120_" in n for n in names)


def test_plan_reads_refuses_boxes_outside_sldem():
    with pytest.raises(ValueError, match="leaves SLDEM2015"):
        pt.plan_reads(512, 58.0, 61.0, 0.0, 1.0)


class FakeReader:
    """Serves heights in km so that metres = 10 * latitude + longitude at each pixel centre (longitude 0-360)."""

    def __init__(self):
        self.requests = 0
        self.bytes = 0

    def rows(self, path, row_bytes, lines, col_byte0, ncols):
        m = re.search(r"SLDEM2015_(\d+)_(\d+)([NS])_(\d+)([NS])_(\d{3})_(\d{3})_FLOAT", path)
        ppd = int(m.group(1))
        lat_max = int(m.group(4)) * (1 if m.group(5) == "N" else -1)
        lon_w = int(m.group(6))
        cols = np.arange(col_byte0 // 4, col_byte0 // 4 + ncols)
        out = []
        for i in lines:
            lat = lat_max - (i + 0.5) / ppd
            lon = lon_w + (cols + 0.5) / ppd
            out.append((10.0 * lat + lon) / 1000.0)  # km, as the tiles store it
        self.requests += len(lines)
        return np.array(out, dtype=np.float32)


def test_fetch_box_stitches_tiles_and_converts_km_to_metres():
    arr, top, west = pt.fetch_box(FakeReader(), 256, -0.5, 0.5, 359.5, 360.5)
    ppd = 256
    assert np.isfinite(arr).all()
    i, j = np.meshgrid(np.arange(arr.shape[0]), np.arange(arr.shape[1]), indexing="ij")
    lat = top - (i + 0.5) / ppd
    lon = (west + (j + 0.5) / ppd) % 360.0
    np.testing.assert_allclose(arr, 10.0 * lat + lon, atol=0.02)  # float32 km -> m


def test_source_choice_by_latitude():
    assert pt.source_for(0.0) == "SLDEM2015" and pt.source_for(-54.0) == "SLDEM2015"  # 155 km is 5.11 deg, so 54.9 is the limit
    assert pt.source_for(-80.13) == "LDEM_60S_60MPP_ADJ" and pt.source_for(-83.76) == "LDEM_60S_60MPP_ADJ"
    for bad in (57.0, -58.0, 80.0):
        with pytest.raises(ValueError):
            pt.source_for(bad)


def test_a_built_sldem_patch_is_centred_on_the_site_in_metres(tmp_path):
    rasterio = pytest.importorskip("rasterio")
    out = tmp_path / "p.tif"
    lat, lon = 10.25, 20.5
    info = pt.build_sldem_patch("t", lat, lon, out, reader=FakeReader())
    assert info["nan_fraction"] < 0.01
    with rasterio.open(out) as ds:
        assert ds.res[0] == pytest.approx(pt.CELL_M) and ds.overviews(1) == [2, 4, 8, 16, 32]
        assert ds.tags()["source"] == "SLDEM2015" and ds.tags()["frame"] == "MOON_ME"
        z = ds.read(1)
        c = z.shape[0] // 2
        assert z[c, c] == pytest.approx(10.0 * lat + lon, abs=0.5)  # the patch centre is the site
        north = z[c - round(30_000 / pt.CELL_M), c]  # 30 km north: latitude higher by 30 km / 30.32 km per degree
        assert north == pytest.approx(10.0 * (lat + 30.0 / pt.KM_PER_DEG) + lon, abs=0.5)
    assert math.isclose(pt.KM_PER_DEG, 30.3234, rel_tol=1e-4)
