"""Small JPL Horizons client for VALIDATION ONLY (pipeline/CLAUDE.md rule 1).

Horizons never produces shipped data here. It gives an independent answer to compare SPICE against.

Query form, confirmed against the live API in T1.2 (see pipeline/reports/first_result.md):

    CENTER='coord@301'  COORD_TYPE='GEODETIC'  SITE_COORD='<east lon deg>,<lat deg>,<alt km>'
    EPHEM_TYPE='OBSERVER'  QUANTITIES='4,13,20'  TLIST='<JD UT> <JD UT> ...'

Quantity 4 is airless apparent azimuth and elevation (azimuth clockwise from north), 13 is the
target's equatorial angular diameter in arcseconds, 20 is the apparent range in km.

Be polite (pipeline/CLAUDE.md rule 10): one request per body with all timestamps in one list, and
every raw reply is saved under pipeline/reports/horizons_raw/ and reused instead of asking again.
"""
from __future__ import annotations

import datetime
import hashlib
import pathlib
import re
import urllib.parse
import urllib.request
from dataclasses import dataclass

ROOT = pathlib.Path(__file__).resolve().parent.parent
CACHE_DIR = ROOT / "pipeline" / "reports" / "horizons_raw"
API_URL = "https://ssd.jpl.nasa.gov/api/horizons.api"
MOON_CENTER = "coord@301"
BODY_IDS = {"sun": "10", "earth": "399"}
UNIX_EPOCH_JD = 2440587.5


@dataclass(frozen=True)
class HorizonsRow:
    time_tag: str  # as printed by Horizons, UTC
    az_deg: float
    el_deg: float
    ang_diam_arcsec: float
    range_km: float
    range_rate_km_s: float


def utc_to_jd(t: datetime.datetime) -> float:
    """Julian date for a UTC datetime (Horizons' UT is UTC for modern dates)."""
    if t.tzinfo is None:
        raise ValueError("give a timezone-aware UTC datetime")
    t = t.astimezone(datetime.timezone.utc)
    return UNIX_EPOCH_JD + t.timestamp() / 86400.0


def build_params(body: str, lon_deg_east: float, lat_deg: float, alt_km: float, utc_times: list[datetime.datetime]) -> dict[str, str]:
    if body not in BODY_IDS:
        raise ValueError(f"body must be one of {sorted(BODY_IDS)}")
    if not utc_times or len(utc_times) > 100:
        raise ValueError("give between 1 and 100 timestamps")
    tlist = " ".join(f"{utc_to_jd(t):.9f}" for t in utc_times)
    return {
        "format": "text",
        "COMMAND": f"'{BODY_IDS[body]}'",
        "OBJ_DATA": "'NO'",
        "MAKE_EPHEM": "'YES'",
        "EPHEM_TYPE": "'OBSERVER'",
        "CENTER": f"'{MOON_CENTER}'",
        "COORD_TYPE": "'GEODETIC'",
        "SITE_COORD": f"'{lon_deg_east:.8f},{lat_deg:.8f},{alt_km:.6f}'",
        "TLIST": f"'{tlist}'",
        "QUANTITIES": "'4,13,20'",
        "ANG_FORMAT": "'DEG'",
        "RANGE_UNITS": "'KM'",
        "CSV_FORMAT": "'NO'",
    }


def cache_path(params: dict[str, str], label: str) -> pathlib.Path:
    digest = hashlib.sha256(urllib.parse.urlencode(sorted(params.items())).encode()).hexdigest()[:10]
    return CACHE_DIR / f"{label}_{digest}.txt"


def fetch(params: dict[str, str], label: str) -> str:
    """Return the raw Horizons reply, from the saved copy when there is one."""
    path = cache_path(params, label)
    if path.exists():
        return path.read_text(encoding="utf-8")
    url = API_URL + "?" + urllib.parse.urlencode(params)
    with urllib.request.urlopen(url, timeout=60) as resp:  # noqa: S310 (fixed https URL)
        text = resp.read().decode("utf-8")
    if "$$SOE" not in text:
        raise RuntimeError("Horizons did not return an ephemeris table:\n" + text[:1500])
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8", newline="\n")
    return text


_NUM = r"[-+]?\d+(?:\.\d+)?(?:[Ee][-+]?\d+)?"


def parse_observer_table(text: str) -> list[HorizonsRow]:
    """Parse the rows between $$SOE and $$EOE for QUANTITIES='4,13,20'.

    Each row: date, time, optional presence flags, azimuth, elevation, angular diameter, range, range rate.
    The flag characters (daylight '*', interfering body 'i') are skipped.
    """
    if "$$SOE" not in text or "$$EOE" not in text:
        raise ValueError("no $$SOE/$$EOE block in the Horizons reply")
    block = text.split("$$SOE", 1)[1].split("$$EOE", 1)[0]
    rows = []
    for line in block.strip().splitlines():
        tokens = line.split()
        if len(tokens) < 7:
            raise ValueError(f"unexpected Horizons row: {line!r}")
        numbers = tokens[-5:]
        if not all(re.fullmatch(_NUM, n) for n in numbers):
            raise ValueError(f"could not read five numbers at the end of: {line!r}")
        az, el, diam, rng, rate = (float(n) for n in numbers)
        rows.append(HorizonsRow(f"{tokens[0]} {tokens[1]}", az, el, diam, rng, rate))
    return rows
