"""Terrain horizon profile for a point on the Moon (docs/CONTRACTS.md section 4, docs/Part03_Fidelity_and_Horizon.md).

For every azimuth the engine marches a ray along the great circle from the site, samples the DEM, and keeps the largest
elevation angle of the terrain as seen from the observer. That maximum is the horizon H(az).

Frames and conventions (CONTRACTS section 1): the Moon is a sphere of radius R = 1737400 m; latitude is planetocentric degrees
(south negative), longitude east-positive; azimuth is clockwise from local north (north 0, east 90); elevation is above the local
horizontal plane. The DEM is on a south polar stereographic grid in its own CRS, so the projection is done by PROJ through
rasterio from the file's own CRS (never hand-coded). Because rays follow true great-circle bearings and true distances, local
north is right by construction and no grid-north rotation is needed.

Algorithm per azimuth theta (CONTRACTS section 4):
  1. z0 = DEM height at the site + observer height.
  2. Ground distances d from one DEM pixel out to max_range, step max(dem resolution, 0.002 d).
     Destination on the sphere:  phi2 = asin(sin phi1 cos del + cos phi1 sin del cos theta),
                                 lam2 = lam1 + atan2(sin theta sin del cos phi1, cos del - sin phi1 sin phi2),  del = d / R.
     Bilinear height z there. If the point is outside the DEM (or on a cell with no data) the ray stops and the azimuth is invalid.
     Elevation angle of that point:  alpha = atan2((R + z) cos(tc) - (R + z0), (R + z) sin(tc)),  tc = d / R.
  3. H(theta) = max alpha.

For an invalid azimuth `elevation_deg` holds the largest angle found before the ray left the DEM, which is only a LOWER BOUND on the
true horizon, or NaN when the ray left before the first sample. It is never filled with 0 and must be shown as "no data"
(valid = 0), never as a flat horizon.

Cost control (pipeline/CLAUDE.md rule 12): near distances read full-resolution windows and far distances read coarser overview
windows, chosen so the cell size never exceeds the sampling step. The whole DEM is never loaded.

Heights are metres above the 1737.4 km sphere (see dem.py for the evidence).
"""
from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np
from numba import njit
from rasterio.warp import transform as warp_transform

from pipeline.horizon.dem import Dem, OutsideDem, Window, bilinear_at

R_M = 1_737_400.0
SPHERE_LONLAT = "+proj=longlat +R=1737400 +no_defs"
STEP_FRACTION = 0.002  # CONTRACTS section 4: step = max(dem resolution, 0.002 * d)


# --------------------------------------------------------------------------- pure helpers
def elevation_angle(d_m: float, z_m: float, z0_m: float, r_m: float = R_M) -> float:
    """Elevation angle (radians) of a terrain point at ground distance d and height z, seen from height z0 (CONTRACTS section 4)."""
    tc = d_m / r_m
    return math.atan2((r_m + z_m) * math.cos(tc) - (r_m + z0_m), (r_m + z_m) * math.sin(tc))


def distance_steps(res_m: float, max_range_m: float) -> np.ndarray:
    """Ground distances from one DEM pixel out to max_range: d_next = d + max(res, 0.002 d)."""
    if max_range_m < res_m:
        raise ValueError("max range is smaller than one DEM pixel")
    d, out = res_m, []
    while d <= max_range_m:
        out.append(d)
        d += max(res_m, STEP_FRACTION * d)
    return np.array(out)


def factor_for_step(step_m: float, res_m: float, factors: tuple[int, ...]) -> int:
    """Largest available decimation factor whose cell is no larger than the sampling step."""
    ok = [f for f in factors if f * res_m <= step_m]
    return max(ok) if ok else 1


def plan_bands(distances: np.ndarray, res_m: float, factors: tuple[int, ...], max_factor: int | None = None) -> list[tuple[int, int, int]]:
    """Split the distance list into consecutive bands (factor, start, stop), nondecreasing factor."""
    allowed = tuple(f for f in factors if max_factor is None or f <= max_factor)
    bands: list[tuple[int, int, int]] = []
    start, current = 0, None
    for i, d in enumerate(distances):
        f = factor_for_step(max(res_m, STEP_FRACTION * d), res_m, allowed)
        if current is None:
            current = f
        elif f != current:
            bands.append((current, start, i))
            start, current = i, f
    if current is not None:
        bands.append((current, start, len(distances)))
    return bands


def destination_points(lat_deg: float, lon_deg: float, az_deg: np.ndarray, d_m: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Latitude and longitude (degrees) of points at bearing az and ground distance d along a great circle, [n_az][n_d]. CONTRACTS section 4."""
    phi1, lam1 = math.radians(lat_deg), math.radians(lon_deg)
    theta = np.radians(np.asarray(az_deg, dtype=np.float64))[:, None]
    delta = (np.asarray(d_m, dtype=np.float64) / R_M)[None, :]
    sin_phi2 = math.sin(phi1) * np.cos(delta) + math.cos(phi1) * np.sin(delta) * np.cos(theta)
    phi2 = np.arcsin(np.clip(sin_phi2, -1.0, 1.0))
    lam2 = lam1 + np.arctan2(np.sin(theta) * np.sin(delta) * math.cos(phi1), np.cos(delta) - math.sin(phi1) * sin_phi2)
    return np.degrees(phi2), np.degrees(lam2)


def project_lonlat(crs, lon_deg: np.ndarray, lat_deg: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Longitude/latitude on the 1737.4 km sphere to the DEM's map metres, through PROJ using the file's own CRS."""
    shape = np.shape(lon_deg)
    x, y = warp_transform(SPHERE_LONLAT, crs, np.ravel(lon_deg).tolist(), np.ravel(lat_deg).tolist())
    return np.array(x).reshape(shape), np.array(y).reshape(shape)


# --------------------------------------------------------------------------- the kernel
@njit(cache=False)  # no on-disk cache: the backend may run on a read-only file system; compiling takes under a second
def _march_band(z, left, top, cell, X, Y, D, z0, r, hmax, alive):
    """Advance every live ray through one band of distances. Updates hmax (radians) and alive in place.

    A ray dies when a sample is outside the window or touches a NaN cell. A dead ray keeps the maximum found so far.
    """
    n_rays, n_steps = X.shape
    rows, cols = z.shape
    for q in range(n_rays):
        if not alive[q]:
            continue
        for k in range(n_steps):
            u = (X[q, k] - left) / cell - 0.5
            v = (top - Y[q, k]) / cell - 0.5
            i0 = int(math.floor(v))
            j0 = int(math.floor(u))
            if i0 < 0 or j0 < 0 or i0 + 1 >= rows or j0 + 1 >= cols:
                alive[q] = False
                break
            fy = v - i0
            fx = u - j0
            a = z[i0, j0]
            b = z[i0, j0 + 1]
            c = z[i0 + 1, j0]
            e = z[i0 + 1, j0 + 1]
            if np.isnan(a) or np.isnan(b) or np.isnan(c) or np.isnan(e):
                alive[q] = False
                break
            h = (1.0 - fy) * ((1.0 - fx) * a + fx * b) + fy * ((1.0 - fx) * c + fx * e)
            tc = D[k] / r
            alpha = math.atan2((r + h) * math.cos(tc) - (r + z0), (r + h) * math.sin(tc))
            if alpha > hmax[q]:
                hmax[q] = alpha


# --------------------------------------------------------------------------- the engine
@dataclass
class HorizonResult:
    lat_deg: float
    lon_deg_east: float
    observer_height_m: float
    site_height_m: float  # DEM height at the site, metres above the 1737.4 km sphere
    az_step_deg: float
    n: int
    elevation_deg: np.ndarray  # [n]; for invalid azimuths a lower bound, or NaN. Never 0-filled.
    valid: np.ndarray  # [n] uint8, 0 where the ray left the DEM before max_range
    partial: bool
    max_range_km: float
    dem_resolution_m: float
    bands: list  # (factor, first_distance_m, last_distance_m) actually used
    cells_read: int

    @property
    def azimuth_deg(self) -> np.ndarray:
        return np.arange(self.n) * self.az_step_deg


def site_height(dem: Dem, x: float, y: float) -> float:
    """Bilinear DEM height at a map point. Raises OutsideDem when the point is off the DEM or on a cell with no data."""
    half = 3 * dem.res_m
    w = dem.read(1, x - half, y - half, x + half, y + half)
    z = bilinear_at(w, x, y) if w.z.size else float("nan")
    if not math.isfinite(z):
        raise OutsideDem("the site is outside the DEM or on a cell with no data")
    return z


def compute_horizon(dem: Dem, lat_deg: float, lon_deg: float, height_m: float = 2.0, az_step_deg: float = 0.5, max_range_km: float = 150.0, max_factor: int | None = None) -> HorizonResult:
    """Horizon profile at a site. lat/lon are planetocentric degrees, east-positive, on the 1737.4 km sphere (frame MOON_ME).

    `height_m` is finite, nonnegative observer height above local ground, not total sphere altitude.
    `max_factor` caps the overview factor used for far rays (None lets the engine choose; 1 forces full resolution, which reads much more).
    Raises OutsideDem when the site itself is not on the DEM.
    """
    if isinstance(height_m, bool) or not isinstance(height_m, (int, float)) or not math.isfinite(height_m) or height_m < 0:
        raise ValueError("height_m must be a finite nonnegative number above local ground")
    n = round(360.0 / az_step_deg)
    if abs(n * az_step_deg - 360.0) > 1e-9 or n < 1:
        raise ValueError("azimuth step must divide 360 degrees")
    sx, sy = project_lonlat(dem.crs, np.array([lon_deg]), np.array([lat_deg]))
    z_site = site_height(dem, float(sx[0]), float(sy[0]))
    z0 = z_site + height_m

    max_range_m = max_range_km * 1000.0
    dist = distance_steps(dem.res_m, max_range_m)
    bands = plan_bands(dist, dem.res_m, tuple(dem.factors), max_factor)
    az = np.arange(n) * az_step_deg
    hmax = np.full(n, -np.inf)
    alive = np.ones(n, dtype=bool)
    used, cells = [], 0
    for factor, i0, i1 in bands:
        idx = np.nonzero(alive)[0]
        if idx.size == 0:
            break
        d = dist[i0:i1]
        lat2, lon2 = destination_points(lat_deg, lon_deg, az[idx], d)
        X, Y = project_lonlat(dem.crs, lon2, lat2)
        cell = dem.res_m * factor
        win: Window = dem.read(factor, float(X.min()) - 2 * cell, float(Y.min()) - 2 * cell, float(X.max()) + 2 * cell, float(Y.max()) + 2 * cell)
        cells += int(win.z.size)
        used.append((factor, float(d[0]), float(d[-1])))
        if win.z.size == 0:
            alive[idx] = False
            continue
        h_sub = hmax[idx].copy()
        a_sub = np.ones(idx.size, dtype=bool)
        _march_band(win.z, win.left, win.top, win.cell, X, Y, d, z0, R_M, h_sub, a_sub)
        hmax[idx] = h_sub
        alive[idx] = a_sub

    elevation = np.where(np.isfinite(hmax), np.degrees(hmax), np.nan)
    valid = alive.astype(np.uint8)
    return HorizonResult(lat_deg, lon_deg, height_m, z_site, az_step_deg, n, elevation, valid, bool(not alive.all()), max_range_km,
                         dem.res_m, used, cells)
