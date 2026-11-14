"""Pick a representative rim point from a 5 m DEM tile, by a fixed rule (T1.2).

The rule uses only the elevation data, so anyone can rerun it and get the same point:

1. Smooth the DEM with a box mean (default 21 x 21 pixels, about 105 m at 5 m) so one noisy pixel
   cannot win.
2. The crater floor centre is the centroid of the smoothed cells within `floor_band_m` of the lowest
   smoothed value.
3. The rim zone is the ring from `rim_min_m` to `rim_max_m` around the floor centre, at least
   `edge_margin_m` away from the tile edge.
4. The representative point is the highest smoothed cell in the rim zone.

This gives a representative point inside a named region, NOT an official landing point
(docs/Part02_Sites.md rule 2). Heights are metres above the 1737.4 km sphere (assumption, T1.5 checks).

Pure numpy; no files are read here.
"""
from __future__ import annotations

import numpy as np

DEFAULTS = {
    "smooth_px": 21,
    "floor_band_m": 100.0,
    "rim_min_m": 8000.0,
    "rim_max_m": 12000.0,
    "edge_margin_m": 500.0,
}


def box_mean(z: np.ndarray, k: int) -> np.ndarray:
    """Mean over k x k windows, valid region only (output is smaller by k-1 in each direction)."""
    if k < 1 or k % 2 == 0:
        raise ValueError("window size must be a positive odd number")
    if min(z.shape) < k:
        raise ValueError("array is smaller than the window")
    c = np.pad(np.cumsum(np.cumsum(z.astype(np.float64), axis=0), axis=1), ((1, 0), (1, 0)))
    s = c[k:, k:] - c[:-k, k:] - c[k:, :-k] + c[:-k, :-k]
    return s / (k * k)


def pick_rim_point(z: np.ndarray, x0: float, y0: float, res_m: float, **overrides) -> dict:
    """Apply the rule above.

    z[row, col] is the elevation grid. Cell (row, col) has its centre at
    x = x0 + (col + 0.5) * res_m and y = y0 - (row + 0.5) * res_m  (rows run downwards, as in a GeoTIFF).
    Returns pixel indices, map coordinates, elevations and the floor centre.
    """
    p = {**DEFAULTS, **overrides}
    if not np.isfinite(z).all():
        raise ValueError("the tile has missing values; handle them before picking a point")
    k = int(p["smooth_px"])
    half = k // 2
    zs = box_mean(z, k)  # zs[i, j] is centred on pixel (i + half, j + half)
    rows = np.arange(zs.shape[0]) + half
    cols = np.arange(zs.shape[1]) + half
    xs = x0 + (cols + 0.5) * res_m
    ys = y0 - (rows + 0.5) * res_m
    gx, gy = np.meshgrid(xs, ys)

    floor_mask = zs <= zs.min() + p["floor_band_m"]
    cx, cy = float(gx[floor_mask].mean()), float(gy[floor_mask].mean())

    radius = np.hypot(gx - cx, gy - cy)
    x_min, x_max = x0, x0 + z.shape[1] * res_m
    y_max, y_min = y0, y0 - z.shape[0] * res_m
    m = p["edge_margin_m"]
    inside = (gx > x_min + m) & (gx < x_max - m) & (gy < y_max - m) & (gy > y_min + m)
    zone = (radius >= p["rim_min_m"]) & (radius <= p["rim_max_m"]) & inside
    if not zone.any():
        raise ValueError("no cells in the rim zone; check the ring radii against the tile")

    masked = np.where(zone, zs, -np.inf)
    i, j = np.unravel_index(int(np.argmax(masked)), masked.shape)
    row, col = int(rows[i]), int(cols[j])
    return {
        "row": row,
        "col": col,
        "x_m": float(xs[j]),
        "y_m": float(ys[i]),
        "elev_pixel_m": float(z[row, col]),
        "elev_smoothed_m": float(zs[i, j]),
        "floor_centre_x_m": cx,
        "floor_centre_y_m": cy,
        "floor_cells": int(floor_mask.sum()),
        "floor_elev_m": float(zs.min()),
        "distance_from_floor_centre_m": float(radius[i, j]),
        "params": p,
    }


def radial_profile(z: np.ndarray, x0: float, y0: float, res_m: float, cx: float, cy: float, ring_m: float = 1000.0, block: int = 10) -> list[dict]:
    """Mean and maximum elevation in rings around (cx, cy), from block-averaged cells. For the report."""
    h, w = (z.shape[0] // block) * block, (z.shape[1] // block) * block
    zb = z[:h, :w].reshape(h // block, block, w // block, block).mean(axis=(1, 3))
    xs = x0 + (np.arange(w // block) * block + block / 2) * res_m
    ys = y0 - (np.arange(h // block) * block + block / 2) * res_m
    gx, gy = np.meshgrid(xs, ys)
    r = np.hypot(gx - cx, gy - cy)
    out = []
    for r0 in np.arange(0.0, float(r.max()), ring_m):
        sel = (r >= r0) & (r < r0 + ring_m)
        if sel.any():
            out.append({"r0_km": r0 / 1000.0, "r1_km": (r0 + ring_m) / 1000.0, "mean_m": float(zb[sel].mean()), "max_m": float(zb[sel].max()), "cells": int(sel.sum())})
    return out


def pick_summit(z: np.ndarray, x0: float, y0: float, res_m: float, smooth_px: int = 21, edge_margin_m: float = 500.0) -> dict:
    """Representative point for a peak or massif: the highest smoothed cell at least `edge_margin_m` inside the tile (T1.4).

    The rule is fixed in advance and uses only the elevation data. The distance from the chosen cell to the nearest
    tile edge is reported, so a ridge that runs off the tile (the highest cell then sits at the margin) is visible
    instead of being hidden. This is a representative point, not a landing recommendation: the highest ground says
    nothing about slopes or hazards.
    """
    if not np.isfinite(z).all():
        raise ValueError("the tile has missing values; handle them before picking a point")
    half = smooth_px // 2
    zs = box_mean(z, smooth_px)
    rows = np.arange(zs.shape[0]) + half
    cols = np.arange(zs.shape[1]) + half
    xs = x0 + (cols + 0.5) * res_m
    ys = y0 - (rows + 0.5) * res_m
    gx, gy = np.meshgrid(xs, ys)
    x_max, y_min = x0 + z.shape[1] * res_m, y0 - z.shape[0] * res_m
    edge = np.minimum.reduce([gx - x0, x_max - gx, y0 - gy, gy - y_min])
    allowed = edge >= edge_margin_m
    if not allowed.any():
        raise ValueError("the edge margin leaves no cells")
    masked = np.where(allowed, zs, -np.inf)
    i, j = np.unravel_index(int(np.argmax(masked)), masked.shape)
    row, col = int(rows[i]), int(cols[j])
    return {
        "row": row,
        "col": col,
        "x_m": float(xs[j]),
        "y_m": float(ys[i]),
        "elev_pixel_m": float(z[row, col]),
        "elev_smoothed_m": float(zs[i, j]),
        "distance_to_tile_edge_m": float(edge[i, j]),
        "tile_max_smoothed_m": float(zs.max()),
        "params": {"smooth_px": smooth_px, "edge_margin_m": edge_margin_m},
    }
