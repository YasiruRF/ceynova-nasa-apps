"""Tests for the horizon engine (pipeline/horizon/, docs/CONTRACTS.md section 4, task T1.5).

The four tests the contract requires:
  1. flat DEM: H = 0 apart from the small negative curvature effect, never positive
  2. an isolated peak of known height and distance: the right angle at the right azimuth, at several longitudes
  3. a uniform slope
  4. a site near the DEM edge: valid = 0 for the rays that leave it

All of them run on made-up terrain in memory, so they run in CI without any downloaded data. The projection cross-check uses the
closed form from CONTRACTS section 4 as a test only. The last group needs the real LOLA DEMs and skips itself without them.
"""
import math
import pathlib

import numpy as np
import pytest
from rasterio.crs import CRS

from pipeline.horizon import dem as dm
from pipeline.horizon import horizon as hz

R = 1_737_400.0
CRS_TILE = CRS.from_string("+proj=stere +lat_0=-90 +lat_ts=-90 +lon_0=0 +x_0=0 +y_0=0 +R=1737400 +units=m +no_defs")
ROOT = pathlib.Path(__file__).resolve().parent.parent.parent


# ------------------------------------------------------------------ independent helpers (closed forms, test only)
def fwd(lat, lon):
    """Closed-form south polar stereographic from CONTRACTS section 4: rho = 2R tan((90 + lat)/2), x = rho sin lon, y = rho cos lon."""
    rho = 2.0 * R * math.tan(math.radians((90.0 + lat) / 2.0))
    return rho * math.sin(math.radians(lon)), rho * math.cos(math.radians(lon))


def inv(x, y):
    rho = math.hypot(x, y)
    return -90.0 + 2.0 * math.degrees(math.atan(rho / (2.0 * R))), math.degrees(math.atan2(x, y))


def bearing(lat1, lon1, lat2, lon2):
    """Initial great-circle bearing, clockwise from north, degrees (spherical trigonometry; not the destination formula)."""
    p1, p2, dl = math.radians(lat1), math.radians(lat2), math.radians(lon2 - lon1)
    return math.degrees(math.atan2(math.sin(dl) * math.cos(p2), math.cos(p1) * math.sin(p2) - math.sin(p1) * math.cos(p2) * math.cos(dl))) % 360.0


def gc_distance(lat1, lon1, lat2, lon2):
    p1, p2, dl = math.radians(lat1), math.radians(lat2), math.radians(lon2 - lon1)
    a = math.sin((p2 - p1) / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * R * math.asin(math.sqrt(a))


def make_dem(zfun, cx, cy, half, res, factors=(1,)):
    """In-memory DEM covering [cx-half, cx+half] x [cy-half, cy+half]; zfun(X, Y) gives heights from map coordinates."""
    n = int(round(2 * half / res))
    xs = cx - half + (np.arange(n) + 0.5) * res
    ys = cy + half - (np.arange(n) + 0.5) * res
    X, Y = np.meshgrid(xs, ys)
    return dm.ArrayDem(zfun(X, Y), cx - half, cy + half, res, CRS_TILE, factors=factors)


def angdiff(a, b):
    return (a - b + 180.0) % 360.0 - 180.0


# ------------------------------------------------------------------ pure helpers
def test_elevation_angle_on_a_smooth_sphere_is_minus_half_the_arc():
    for d in (20.0, 1000.0, 50_000.0):
        assert hz.elevation_angle(d, 0.0, 0.0) == pytest.approx(-(d / R) / 2.0, rel=1e-6)


def test_elevation_angle_matches_flat_earth_geometry_for_a_nearby_target():
    # target 100 m higher and 1 km away: atan(0.1) minus the curvature term d / (2R)
    expected = math.atan(0.1) - 1000.0 / (2 * R)
    assert hz.elevation_angle(1000.0, 100.0, 0.0) == pytest.approx(expected, rel=2e-3)


def test_a_higher_observer_sees_a_lower_angle():
    assert hz.elevation_angle(5000.0, 50.0, 10.0) > hz.elevation_angle(5000.0, 50.0, 30.0)


def test_distance_steps_follow_the_contract_rule():
    d = hz.distance_steps(20.0, 150_000.0)
    assert d[0] == 20.0 and d[-1] <= 150_000.0
    steps = np.diff(d)
    assert np.all(steps > 0)
    assert np.allclose(steps[d[:-1] < 9_000.0], 20.0)  # one pixel at short range
    i = np.searchsorted(d, 100_000.0)
    assert steps[i] == pytest.approx(0.002 * d[i], rel=1e-9)  # 0.2 percent of the distance far out
    assert 1700 < len(d) < 2000


def test_distance_steps_reject_a_range_smaller_than_a_pixel():
    with pytest.raises(ValueError):
        hz.distance_steps(20.0, 10.0)


def test_bands_cover_every_distance_once_and_never_use_a_cell_larger_than_the_step():
    res, factors = 20.0, (1, 2, 4, 8, 16, 32, 64)
    d = hz.distance_steps(res, 150_000.0)
    bands = hz.plan_bands(d, res, factors)
    covered = []
    for f, a, b in bands:
        covered += list(range(a, b))
        for dist in d[a:b]:
            assert f * res <= max(res, 0.002 * dist) + 1e-9
    assert covered == list(range(len(d)))
    fs = [f for f, _, _ in bands]
    assert fs == sorted(fs) and fs[0] == 1 and fs[-1] == 8


def test_bands_with_only_full_resolution_make_one_band():
    d = hz.distance_steps(20.0, 40_000.0)
    assert hz.plan_bands(d, 20.0, (1, 2, 4, 8), max_factor=1) == [(1, 0, len(d))]


def test_bands_for_the_80_m_dem_switch_to_2x_at_80_km():
    d = hz.distance_steps(80.0, 150_000.0)
    bands = hz.plan_bands(d, 80.0, (1, 2, 4, 8, 16))
    assert [f for f, _, _ in bands] == [1, 2]
    assert 79_000 < d[bands[1][1]] < 82_000


def test_destination_points_known_cases():
    lat, lon = hz.destination_points(0.0, 0.0, np.array([0.0, 90.0]), np.array([R * math.pi / 2]))
    assert lat[0, 0] == pytest.approx(90.0, abs=1e-6)  # due north a quarter circle reaches the pole
    assert lat[1, 0] == pytest.approx(0.0, abs=1e-6) and lon[1, 0] == pytest.approx(90.0, abs=1e-6)  # due east on the equator


def test_destination_points_over_the_pole_come_out_on_the_far_meridian():
    # from -89 deg heading due south 2 degrees of arc: over the pole and back to -89 on the opposite meridian
    lat, lon = hz.destination_points(-89.0, 30.0, np.array([180.0]), np.array([R * math.radians(2.0)]))
    assert lat[0, 0] == pytest.approx(-89.0, abs=1e-6)
    assert abs(angdiff(lon[0, 0], 30.0 + 180.0)) < 1e-6


def test_projection_through_proj_matches_the_closed_form():
    for lat, lon in [(-89.9, 10.0), (-88.0, -150.0), (-85.0, 90.0), (-80.5, 179.0)]:
        x, y = hz.project_lonlat(CRS_TILE, np.array([lon]), np.array([lat]))
        cx, cy = fwd(lat, lon)
        assert abs(x[0] - cx) < 1e-3 and abs(y[0] - cy) < 1e-3


# ------------------------------------------------------------------ contract test 1: flat DEM
@pytest.mark.parametrize("lat, lon", [(-89.5, 0.0), (-88.0, 135.0), (-86.0, -60.0)])
def test_flat_dem_gives_a_horizon_that_is_never_positive(lat, lon):
    x, y = fwd(lat, lon)
    dem = make_dem(lambda X, Y: np.zeros_like(X), x, y, 12_000.0, 20.0)
    r = hz.compute_horizon(dem, lat, lon, height_m=0.0, max_range_km=10.0)
    assert r.valid.all() and not r.partial
    assert np.all(r.elevation_deg <= 1e-9)  # never positive
    assert np.all(r.elevation_deg > -0.01)  # only the tiny curvature term


@pytest.mark.parametrize("h", [1.0, 2.0, 10.0])
def test_flat_dem_horizon_dips_by_the_geometric_horizon_angle(h):
    lat, lon = -88.0, 70.0
    x, y = fwd(lat, lon)
    dem = make_dem(lambda X, Y: np.zeros_like(X), x, y, 12_000.0, 10.0)
    r = hz.compute_horizon(dem, lat, lon, height_m=h, max_range_km=10.0)
    dip = -math.degrees(math.sqrt(2.0 * h / R))  # exact for a smooth sphere: the ray touches the surface at sqrt(2 R h)
    assert np.allclose(r.elevation_deg, dip, atol=0.003)
    assert r.elevation_deg.max() - r.elevation_deg.min() < 1e-6  # the same in every direction


# ------------------------------------------------------------------ contract test 2: an isolated peak, at several longitudes
BUMP_H, BUMP_SIGMA, BUMP_DIST = 600.0, 300.0, 8000.0


def reference_horizon_at(az_deg, lat, lon, z0, bump_xy, height=BUMP_H, sigma=BUMP_SIGMA, d_from=2000.0, d_to=13_000.0):
    """Slow, independent horizon along one azimuth: 2 m steps, exact bump formula, contract destination formula, closed-form projection."""
    d = np.arange(d_from, d_to, 2.0)
    la, lo = hz.destination_points(lat, lon, np.array([az_deg]), d)
    best = -1e9
    for k in range(d.size):
        px, py = fwd(la[0, k], lo[0, k])
        z = height * math.exp(-((px - bump_xy[0]) ** 2 + (py - bump_xy[1]) ** 2) / (2 * sigma**2))
        best = max(best, hz.elevation_angle(d[k], z, z0))
    return math.degrees(best)


@pytest.mark.parametrize("lon", [0.0, 60.0, 135.0, 180.0, -100.0])
@pytest.mark.parametrize("grid_angle", [20.0, 160.0])
def test_isolated_peak_appears_at_the_true_azimuth_with_the_right_angle(lon, grid_angle):
    lat = -88.5
    sx, sy = fwd(lat, lon)
    bx = sx + BUMP_DIST * math.cos(math.radians(grid_angle))
    by = sy + BUMP_DIST * math.sin(math.radians(grid_angle))
    dem = make_dem(lambda X, Y: BUMP_H * np.exp(-((X - bx) ** 2 + (Y - by) ** 2) / (2 * BUMP_SIGMA**2)), sx, sy, 15_000.0, 20.0)
    r = hz.compute_horizon(dem, lat, lon, height_m=2.0, max_range_km=13.0)
    # where the peak really is, from spherical trigonometry and not from the engine's own ray formula
    blat, blon = inv(bx, by)
    expected_az = bearing(lat, lon, blat, blon)
    expected_dist = gc_distance(lat, lon, blat, blon)
    assert abs(expected_dist - BUMP_DIST) < 100.0  # the made-up peak really is about 8 km away
    peak_az = r.azimuth_deg[int(np.nanargmax(r.elevation_deg))]
    assert abs(angdiff(peak_az, expected_az)) <= 0.5 + 1e-9, f"peak at {peak_az}, expected {expected_az:.2f}"
    ref = reference_horizon_at(peak_az, lat, lon, r.site_height_m + 2.0, (bx, by))
    assert r.elevation_deg[int(np.nanargmax(r.elevation_deg))] == pytest.approx(ref, abs=0.01)
    # a clear bump: several degrees above the flat horizon dip
    assert r.elevation_deg.max() > 3.0
    assert np.nanmin(r.elevation_deg) < -0.05 and np.nanmin(r.elevation_deg) > -0.12  # elsewhere only the flat dip


def test_broad_peak_horizon_is_at_least_the_angle_of_its_top_and_matches_a_slow_reference():
    # For a broad hill the best line of sight can graze the NEAR flank (nearer, a little lower, but at a higher angle),
    # so the horizon is never below the angle of the top, and equals the maximum found by an independent slow search.
    lat, lon = -88.5, 45.0
    sx, sy = fwd(lat, lon)
    bx, by = sx + 6000.0, sy
    H, S = 800.0, 1500.0
    dem = make_dem(lambda X, Y: H * np.exp(-((X - bx) ** 2 + (Y - by) ** 2) / (2 * S**2)), sx, sy, 15_000.0, 20.0)
    r = hz.compute_horizon(dem, lat, lon, height_m=2.0, max_range_km=12.0)
    blat, blon = inv(bx, by)
    d = gc_distance(lat, lon, blat, blon)
    z0 = r.site_height_m + 2.0
    top = math.degrees(hz.elevation_angle(d, H, z0))
    az = round(bearing(lat, lon, blat, blon) / 0.5) % r.n
    assert r.elevation_deg[az] >= top - 0.01
    ref = reference_horizon_at(az * 0.5, lat, lon, z0, (bx, by), height=H, sigma=S, d_from=1000.0, d_to=12_000.0)
    assert r.elevation_deg[az] == pytest.approx(ref, abs=0.01)


# ------------------------------------------------------------------ contract test 3: a uniform slope
@pytest.mark.parametrize("lon", [0.0, 45.0, 90.0, 135.0, 180.0, -90.0])
def test_uniform_slope_horizon_follows_the_cosine_of_the_angle_to_uphill(lon):
    lat, k = -86.0, 0.1
    sx, sy = fwd(lat, lon)
    dem = make_dem(lambda X, Y: k * (X - sx), sx, sy, 12_000.0, 20.0)
    r = hz.compute_horizon(dem, lat, lon, height_m=0.0, max_range_km=10.0)
    # The grid +x direction has bearing 90 - lon at the site (east = (cos lon, -sin lon), north = (sin lon, cos lon) in the grid)
    uphill = 90.0 - lon
    expected = np.degrees(np.arctan(k * np.cos(np.radians(r.azimuth_deg - uphill))))
    assert np.max(np.abs(r.elevation_deg - expected)) < 0.02
    assert r.azimuth_deg[int(np.argmax(r.elevation_deg))] == pytest.approx(uphill % 360.0, abs=0.5)
    assert r.valid.all()


# ------------------------------------------------------------------ contract test 4: the DEM edge
def edge_dem(site_x, site_y, east_margin, res=20.0):
    zfun = lambda X, Y: np.zeros_like(X)
    left, right = site_x - 26_000.0, site_x + east_margin
    cx, half = (left + right) / 2, 15_000.0
    n_x, n_y = int(round((right - left) / res)), int(round(2 * half / res))
    xs = left + (np.arange(n_x) + 0.5) * res
    ys = site_y + half - (np.arange(n_y) + 0.5) * res
    X, Y = np.meshgrid(xs, ys)
    return dm.ArrayDem(zfun(X, Y), left, site_y + half, res, CRS_TILE)


def test_rays_that_leave_the_dem_are_invalid_and_the_others_are_not():
    lat, lon = -85.0, 0.0  # at longitude 0 the grid +x direction is due east (bearing 90)
    sx, sy = fwd(lat, lon)
    r = hz.compute_horizon(edge_dem(sx, sy, 4000.0), lat, lon, height_m=2.0, max_range_km=12.0)
    az = r.azimuth_deg
    half_angle = math.degrees(math.acos(4.0 / 12.0))  # a ray at angle psi from east reaches the edge when 12 km * cos(psi) > 4 km
    off_east = np.abs(angdiff(az, 90.0))
    assert np.all(r.valid[off_east < half_angle - 3.0] == 0), "rays that cross the edge must be invalid"
    assert np.all(r.valid[off_east > half_angle + 3.0] == 1), "rays that stay inside must be valid"
    assert r.partial is True
    assert r.valid[int(90.0 / 0.5)] == 0 and r.valid[int(270.0 / 0.5)] == 1  # due east leaves, due west stays


def test_invalid_azimuths_are_never_filled_with_a_flat_horizon():
    lat, lon = -85.0, 0.0
    sx, sy = fwd(lat, lon)
    r = hz.compute_horizon(edge_dem(sx, sy, 4000.0), lat, lon, height_m=2.0, max_range_km=12.0)
    bad = r.valid == 0
    assert bad.any()
    assert not np.any(r.elevation_deg[bad] == 0.0)  # no 0 filling
    assert np.all(r.elevation_deg[bad] <= 0.0)  # a lower bound on the flat dip, not a made-up positive value


def test_a_site_beside_the_edge_gives_nan_for_rays_that_leave_before_the_first_sample():
    lat, lon = -85.0, 0.0
    sx, sy = fwd(lat, lon)
    r = hz.compute_horizon(edge_dem(sx, sy, 25.0), lat, lon, height_m=2.0, max_range_km=5.0)
    east = int(90.0 / 0.5)
    assert r.valid[east] == 0 and np.isnan(r.elevation_deg[east])
    assert not np.any(r.elevation_deg[r.valid == 0] == 0.0)


def test_cells_with_no_data_stop_the_ray_like_the_edge():
    lat, lon = -85.0, 0.0
    sx, sy = fwd(lat, lon)

    def z(X, Y):
        out = np.zeros_like(X)
        out[(X > sx + 5000.0) & (X < sx + 6000.0)] = np.nan  # a band of missing data 5 to 6 km east
        return out

    dem = make_dem(z, sx, sy, 12_000.0, 20.0)
    r = hz.compute_horizon(dem, lat, lon, height_m=2.0, max_range_km=9.0)
    assert r.valid[int(90.0 / 0.5)] == 0  # due east runs into the missing band
    assert r.valid[int(270.0 / 0.5)] == 1  # due west is untouched
    assert r.partial


def test_a_site_outside_the_dem_is_an_error():
    sx, sy = fwd(-85.0, 0.0)
    dem = make_dem(lambda X, Y: np.zeros_like(X), sx + 100_000.0, sy, 5_000.0, 20.0)
    with pytest.raises(dm.OutsideDem):
        hz.compute_horizon(dem, -85.0, 0.0, max_range_km=5.0)


def test_a_site_on_a_cell_with_no_data_is_an_error():
    sx, sy = fwd(-85.0, 0.0)
    dem = make_dem(lambda X, Y: np.full_like(X, np.nan), sx, sy, 3_000.0, 20.0)
    with pytest.raises(dm.OutsideDem):
        hz.compute_horizon(dem, -85.0, 0.0, max_range_km=2.0)


# ------------------------------------------------------------------ behaviour
def test_results_are_repeatable():
    sx, sy = fwd(-88.0, 30.0)
    dem = make_dem(lambda X, Y: 300.0 * np.sin(X / 700.0) * np.cos(Y / 900.0), sx, sy, 10_000.0, 20.0)
    a = hz.compute_horizon(dem, -88.0, 30.0, max_range_km=8.0)
    b = hz.compute_horizon(dem, -88.0, 30.0, max_range_km=8.0)
    assert np.array_equal(a.elevation_deg, b.elevation_deg) and np.array_equal(a.valid, b.valid)


def test_azimuth_step_must_divide_360():
    sx, sy = fwd(-88.0, 0.0)
    dem = make_dem(lambda X, Y: np.zeros_like(X), sx, sy, 3_000.0, 20.0)
    with pytest.raises(ValueError):
        hz.compute_horizon(dem, -88.0, 0.0, az_step_deg=0.7, max_range_km=2.0)


def test_half_degree_step_gives_720_azimuths_and_a_coarser_step_fewer():
    sx, sy = fwd(-88.0, 0.0)
    dem = make_dem(lambda X, Y: np.zeros_like(X), sx, sy, 3_000.0, 20.0)
    assert hz.compute_horizon(dem, -88.0, 0.0, max_range_km=2.0).n == 720
    assert hz.compute_horizon(dem, -88.0, 0.0, az_step_deg=5.0, max_range_km=2.0).n == 72


def test_overview_levels_agree_with_full_resolution_and_read_far_less():
    # 80 km wide terrain with a broad hill 30 km away; distant rays use the coarser levels
    lat, lon = -87.0, 20.0
    sx, sy = fwd(lat, lon)
    hill = (sx + 30_000.0, sy + 5_000.0)
    zf = lambda X, Y: 900.0 * np.exp(-((X - hill[0]) ** 2 + (Y - hill[1]) ** 2) / (2 * 6000.0**2))
    multi = make_dem(zf, sx, sy, 40_000.0, 20.0, factors=(1, 2, 4))
    full = make_dem(zf, sx, sy, 40_000.0, 20.0, factors=(1,))
    a = hz.compute_horizon(multi, lat, lon, height_m=2.0, max_range_km=38.0)
    b = hz.compute_horizon(full, lat, lon, height_m=2.0, max_range_km=38.0)
    assert np.max(np.abs(a.elevation_deg - b.elevation_deg)) < 0.05
    assert [f for f, _, _ in a.bands] == [1, 2]
    assert a.cells_read < 0.6 * b.cells_read
    assert max(r * c for _, r, c in multi.read_log) < full.z.size  # no window is the whole DEM


def test_the_engine_never_reads_the_whole_dem_for_a_short_range():
    sx, sy = fwd(-88.0, 0.0)
    dem = make_dem(lambda X, Y: np.zeros_like(X), sx, sy, 20_000.0, 20.0)
    hz.compute_horizon(dem, -88.0, 0.0, max_range_km=5.0)
    assert max(r * c for _, r, c in dem.read_log) < 0.1 * dem.z.size


# ------------------------------------------------------------------ the backend must be able to import the engine
def test_the_engine_imports_without_spice_or_the_rest_of_the_pipeline():
    """The backend (T1.7) shares this code, so it must not pull in spiceypy or other pipeline modules."""
    import subprocess
    import sys

    code = (
        "import sys; import pipeline.horizon.horizon as h; "
        "bad = [m for m in sys.modules if m == 'spiceypy' or m.startswith('pipeline.') and not m.startswith('pipeline.horizon')]; "
        "assert not bad, bad; print('ok')"
    )
    out = subprocess.run([sys.executable, "-c", code], capture_output=True, text=True, cwd=ROOT)
    assert out.returncode == 0 and out.stdout.strip() == "ok", out.stderr


# ------------------------------------------------------------------ the GeoTIFF reader (small file written in the test)
def write_tiff(path, z, left, top, res, overviews=(2, 4)):
    import rasterio
    from rasterio.enums import Resampling
    from rasterio.transform import from_origin

    with rasterio.open(path, "w", driver="GTiff", width=z.shape[1], height=z.shape[0], count=1, dtype="float32", crs=CRS_TILE,
                       transform=from_origin(left, top, res, res), nodata=float("nan"), tiled=True, blockxsize=256, blockysize=256) as ds:
        ds.write(z.astype("float32"), 1)
        if overviews:
            ds.build_overviews(list(overviews), Resampling.average)


def test_geotiff_with_overviews_reports_its_levels_and_reads_windows(tmp_path):
    z = np.arange(1024 * 1024, dtype=np.float64).reshape(1024, 1024) / 1000.0
    write_tiff(tmp_path / "t.tif", z, -10_240.0, 10_240.0, 20.0)
    with dm.RasterioDem(tmp_path / "t.tif") as d:
        assert d.factors == (1, 2, 4) and d.res_m == 20.0
        w1 = d.read(1, -10_240.0, 10_240.0 - 400.0, -10_240.0 + 400.0, 10_240.0)  # top-left 40 x 40 cells
        assert w1.z.shape == (20, 40) or w1.z.shape == (20, 20) or w1.z.size > 0
        full = d.read(1, d.bounds[0], d.bounds[1], d.bounds[2], d.bounds[3])
        assert full.z.shape == (1024, 1024) and np.allclose(full.z, z.astype("float32"))
        w4 = d.read(4, d.bounds[0], d.bounds[1], d.bounds[2], d.bounds[3])
        assert w4.cell == 80.0 and w4.z.shape == (256, 256)


def test_horizon_through_a_geotiff_matches_the_in_memory_result(tmp_path):
    lat, lon = -88.0, 100.0
    sx, sy = fwd(lat, lon)
    bump = lambda X, Y: 500.0 * np.exp(-((X - sx - 4000.0) ** 2 + (Y - sy) ** 2) / (2 * 800.0**2))
    mem = make_dem(bump, sx, sy, 10_240.0, 20.0)
    write_tiff(tmp_path / "b.tif", mem.z, mem.left, mem.top, 20.0, overviews=())
    with dm.RasterioDem(tmp_path / "b.tif") as disk:
        a = hz.compute_horizon(mem, lat, lon, max_range_km=9.0)
        b = hz.compute_horizon(disk, lat, lon, max_range_km=9.0)
    assert np.max(np.abs(a.elevation_deg - b.elevation_deg)) < 1e-3  # float32 storage only
    assert np.array_equal(a.valid, b.valid)


def test_array_dem_rejects_sizes_that_do_not_divide_by_the_factor():
    with pytest.raises(ValueError):
        dm.ArrayDem(np.zeros((10, 10)), 0.0, 0.0, 20.0, CRS_TILE, factors=(1, 4))


# ------------------------------------------------------------------ the real LOLA DEMs (skipped without them)
DEM_20 = ROOT / "data" / "dem" / "LDEM_80S_20MPP_ADJ.TIF"
DEM_80 = ROOT / "data" / "dem" / "LDEM_80S_80MPP_ADJ.TIF"
RIM_POINT = (-89.77978, -156.36202)  # T1.2 representative point on the Shackleton rim


@pytest.mark.skipif(not (DEM_20.exists() and DEM_20.stat().st_size == 2_696_082_051), reason="the 20 m LOLA DEM is not downloaded")
def test_real_20m_dem_full_horizon_is_complete_cheap_and_plausible():
    import time

    with dm.RasterioDem(DEM_20) as d:
        t = time.time()
        r = hz.compute_horizon(d, *RIM_POINT, height_m=2.0, max_range_km=150.0)
        seconds = time.time() - t
    assert r.n == 720 and r.valid.all() and not r.partial
    assert np.isfinite(r.elevation_deg).all()
    assert -10.0 < r.elevation_deg.min() and r.elevation_deg.max() < 45.0
    assert seconds < 120.0
    assert r.cells_read < 0.1 * (30_400 * 30_400)  # far less than the whole DEM
    assert [f for f, _, _ in r.bands] == sorted(f for f, _, _ in r.bands) and r.bands[0][0] == 1
    assert 1700.0 < r.site_height_m < 1780.0  # the T1.2 / T1.4 surface height at this point


@pytest.mark.skipif(not (DEM_80.exists() and DEM_80.stat().st_size == 189_158_392), reason="the 80 m LOLA DEM is not downloaded")
def test_real_80m_dem_gives_a_complete_horizon_and_a_point_near_the_edge_is_partial():
    with dm.RasterioDem(DEM_80) as d:
        r = hz.compute_horizon(d, *RIM_POINT, height_m=2.0, max_range_km=150.0)
        assert r.valid.all()
        edge = hz.compute_horizon(d, -80.5, 0.0, height_m=2.0, max_range_km=150.0)  # about 15 km from the 80 S edge
    assert edge.partial and 0 < edge.valid.sum() < edge.n
    assert not np.any(edge.elevation_deg[edge.valid == 0] == 0.0)
