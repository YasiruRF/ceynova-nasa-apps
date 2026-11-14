"""Sun and Earth as seen from a point on the Moon's surface (docs/CONTRACTS.md section 1).

Frame: every vector is in MOON_ME, origin at the Moon's centre, km. Latitude is planetocentric degrees
(south negative), longitude east-positive. Azimuth is clockwise from local north, elevation is above
the local horizontal plane. The Moon is a sphere of radius R = 1737.4 km and "up" is radial.

The pure functions need only numpy. `body_vector_moon_me` needs SPICE with pipeline/meta.tm loaded.
"""
from __future__ import annotations

import math

import numpy as np

MOON_RADIUS_KM = 1737.4  # CONTRACTS section 1; matches pck00011.tpc (T1.1)
SUN_RADIUS_KM = 695_700.0  # pck00011.tpc, confirmed in T1.1 (CONTRACTS section 1)
EARTH_RADIUS_KM = 6378.137  # equatorial, as Horizons uses for its disk; see first_result.md for the 6371 km assumption


def site_frame(lat_deg: float, lon_deg_east: float) -> dict[str, np.ndarray]:
    """Local up, east and north unit vectors in MOON_ME (CONTRACTS section 1)."""
    phi, lam = math.radians(lat_deg), math.radians(lon_deg_east)
    up = np.array([math.cos(phi) * math.cos(lam), math.cos(phi) * math.sin(lam), math.sin(phi)])
    east = np.array([-math.sin(lam), math.cos(lam), 0.0])
    north = np.array([-math.sin(phi) * math.cos(lam), -math.sin(phi) * math.sin(lam), math.cos(phi)])
    return {"up": up, "east": east, "north": north}


def site_position_km(lat_deg: float, lon_deg_east: float, height_m: float = 0.0) -> np.ndarray:
    """r_site = (R + h/1000) * up, in MOON_ME, km."""
    return (MOON_RADIUS_KM + height_m / 1000.0) * site_frame(lat_deg, lon_deg_east)["up"]


def sky_of(r_body_km: np.ndarray, lat_deg: float, lon_deg_east: float, height_m: float, body_radius_km: float) -> dict[str, float]:
    """Azimuth, elevation, distance and angular radius of a body seen from the site.

    r_body_km is the vector from the Moon's centre to the body (parallax comes from subtracting r_site).
    """
    f = site_frame(lat_deg, lon_deg_east)
    v = np.asarray(r_body_km, dtype=float) - site_position_km(lat_deg, lon_deg_east, height_m)
    dist = float(np.linalg.norm(v))
    x_e, x_n, x_u = float(v @ f["east"]), float(v @ f["north"]), float(v @ f["up"])
    return {
        "az_deg": math.degrees(math.atan2(x_e, x_n)) % 360.0,
        "el_deg": math.degrees(math.asin(x_u / dist)),
        "dist_km": dist,
        "angrad_deg": math.degrees(math.asin(body_radius_km / dist)),
    }


def body_vector_moon_me(body: str, et: float, abcorr: str = "LT+S") -> np.ndarray:
    """Moon centre to body, MOON_ME, km. SPICE must be loaded (spiceypy.furnsh("pipeline/meta.tm")).

    With abcorr "LT+S" SPICE agrees with Horizons to 0.000021 degrees at one point and two times (T1.2): the
    MOON_ME rotation is applied at the observer's epoch. Rotating at the light-time-corrected epoch
    instead is wrong by up to 0.075 degrees for the Sun.
    """
    import spiceypy as sp

    state, _light_time = sp.spkezr(body.upper(), et, "MOON_ME", abcorr, "MOON")
    return np.array(state[:3], dtype=float)
