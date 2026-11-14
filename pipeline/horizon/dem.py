"""DEM access for the horizon engine: read only windows, never a whole file (pipeline/CLAUDE.md rule 12).

Two sources with the same small interface:

* `RasterioDem` reads a GeoTIFF window by window. For distant rays it opens the file's own overviews (the PGDA
  LOLA DEMs are cloud-optimised GeoTIFFs with overviews), so a 150 km horizon never needs a full-resolution window.
* `ArrayDem` wraps an array in memory. It is used by the tests and can build coarser levels by block mean.

Both give heights in metres, NaN where there is no data, on a south polar stereographic grid given by the file's own CRS.
Pixel (row, col) of a level with cell size `cell` has its centre at x = left + (col + 0.5) * cell and y = top - (row + 0.5) * cell.
Heights are metres above the 1737.4 km sphere (docs/CONTRACTS.md section 1; supported by PGDA product 69 and 95 pages
and the Barker et al. 2021 paper, see docs/Part03_Fidelity_and_Horizon.md).
"""
from __future__ import annotations

import math
import pathlib
from dataclasses import dataclass, field

import numpy as np


class OutsideDem(ValueError):
    """The requested point is outside the DEM, or on a cell with no data."""


@dataclass
class Window:
    """Heights for a rectangle of one resolution level."""

    z: np.ndarray  # [rows][cols], float32 or float64, NaN = no data
    left: float  # x of the left edge, map metres
    top: float  # y of the top edge, map metres
    cell: float  # cell size of this level, metres


class Dem:
    """Interface (duck-typed). Attributes: crs, res_m (native cell size), bounds (left, bottom, right, top), factors (tuple of ints, includes 1)."""

    crs: object
    res_m: float
    bounds: tuple[float, float, float, float]
    factors: tuple[int, ...]

    def read(self, factor: int, left: float, bottom: float, right: float, top: float) -> Window:  # pragma: no cover - interface
        raise NotImplementedError


def _snap_window(l0: float, b0: float, r0: float, t0: float, dem_left: float, dem_top: float, cell: float, n_cols: int, n_rows: int) -> tuple[int, int, int, int]:
    """Pixel window (col0, row0, col1, row1) covering the rectangle, clipped to the level's size."""
    col0 = max(0, int(math.floor((l0 - dem_left) / cell)))
    col1 = min(n_cols, int(math.ceil((r0 - dem_left) / cell)))
    row0 = max(0, int(math.floor((dem_top - t0) / cell)))
    row1 = min(n_rows, int(math.ceil((dem_top - b0) / cell)))
    return col0, row0, col1, row1


@dataclass
class ArrayDem(Dem):
    """A DEM held in memory. `levels` is built from block means when factors beyond 1 are asked for."""

    z: np.ndarray
    left: float
    top: float
    res_m: float
    crs: object
    factors: tuple[int, ...] = (1,)
    read_log: list = field(default_factory=list)  # (factor, rows, cols) of every window read, for tests

    def __post_init__(self):
        self.z = np.asarray(self.z, dtype=np.float64)
        rows, cols = self.z.shape
        self.bounds = (self.left, self.top - rows * self.res_m, self.left + cols * self.res_m, self.top)
        self._levels = {1: self.z}
        for f in self.factors:
            if f == 1:
                continue
            if rows % f or cols % f:
                raise ValueError("array size must be a multiple of every decimation factor")
            self._levels[f] = self.z.reshape(rows // f, f, cols // f, f).mean(axis=(1, 3))

    def read(self, factor: int, left: float, bottom: float, right: float, top: float) -> Window:
        if factor not in self._levels:
            raise ValueError(f"no level with factor {factor}")
        lvl = self._levels[factor]
        cell = self.res_m * factor
        c0, r0, c1, r1 = _snap_window(left, bottom, right, top, self.left, self.top, cell, lvl.shape[1], lvl.shape[0])
        if c1 <= c0 or r1 <= r0:
            return Window(np.empty((0, 0)), self.left, self.top, cell)
        sub = lvl[r0:r1, c0:c1]
        self.read_log.append((factor, sub.shape[0], sub.shape[1]))
        return Window(sub, self.left + c0 * cell, self.top - r0 * cell, cell)


class RasterioDem(Dem):
    """A GeoTIFF read through rasterio, window by window, using the file's own overviews for coarse levels."""

    def __init__(self, path: str | pathlib.Path):
        import rasterio

        self._rasterio = rasterio
        self.path = str(path)
        self._base = rasterio.open(self.path)
        ds = self._base
        if ds.res[0] != ds.res[1]:
            raise ValueError("non-square pixels are not supported")
        self.crs = ds.crs
        self.res_m = float(ds.res[0])
        self.bounds = tuple(float(b) for b in ds.bounds)
        self._overviews = list(ds.overviews(1))
        self.factors = (1, *self._overviews)
        self._handles = {1: ds}
        self.read_log: list = []

    def _handle(self, factor: int):
        if factor not in self._handles:
            self._handles[factor] = self._rasterio.open(self.path, overview_level=self._overviews.index(factor))
        return self._handles[factor]

    def read(self, factor: int, left: float, bottom: float, right: float, top: float) -> Window:
        if factor not in self.factors:
            raise ValueError(f"the file has no overview with factor {factor}")
        ds = self._handle(factor)
        cell = float(ds.res[0])
        c0, r0, c1, r1 = _snap_window(left, bottom, right, top, ds.bounds.left, ds.bounds.top, cell, ds.width, ds.height)
        if c1 <= c0 or r1 <= r0:
            return Window(np.empty((0, 0)), ds.bounds.left, ds.bounds.top, cell)
        arr = ds.read(1, window=self._rasterio.windows.Window(c0, r0, c1 - c0, r1 - r0)).astype(np.float64)
        if ds.nodata is not None and not np.isnan(ds.nodata):
            arr[arr == ds.nodata] = np.nan
        self.read_log.append((factor, arr.shape[0], arr.shape[1]))
        return Window(arr, ds.bounds.left + c0 * cell, ds.bounds.top - r0 * cell, cell)

    def close(self):
        for h in self._handles.values():
            h.close()

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.close()


def bilinear_at(w: Window, x: float, y: float) -> float:
    """Height at a map point from one window, or NaN when the point is not between four valid cell centres."""
    u = (x - w.left) / w.cell - 0.5
    v = (w.top - y) / w.cell - 0.5
    i0, j0 = int(math.floor(v)), int(math.floor(u))
    if i0 < 0 or j0 < 0 or i0 + 1 >= w.z.shape[0] or j0 + 1 >= w.z.shape[1]:
        return float("nan")
    fy, fx = v - i0, u - j0
    z = w.z
    return float((1 - fy) * ((1 - fx) * z[i0, j0] + fx * z[i0, j0 + 1]) + fy * ((1 - fx) * z[i0 + 1, j0] + fx * z[i0 + 1, j0 + 1]))
