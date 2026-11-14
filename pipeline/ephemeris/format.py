"""Ephemeris file format: ephemeris/<year>.bin (docs/CONTRACTS.md section 2). Pure Python and numpy; no SPICE.

Layout, little-endian:
    bytes 0..3     uint32 N, the length of the JSON header below including its padding
    bytes 4..4+N   UTF-8 JSON header, padded with spaces so that 4 + N is a multiple of 4
    then           float32 array, shape [count][7]

Per sample: sun_ux, sun_uy, sun_uz (unit vector Moon centre to Sun), sun_dist_km, earth_x_km, earth_y_km,
earth_z_km (Moon centre to Earth). All in MOON_ME. The float32 array starts on a 4-byte boundary so the
browser can view it as a Float32Array without copying.

Window: a file starts PAD samples before Jan 1 00:00 UTC of its year and ends PAD samples after Jan 1 00:00 UTC
of the next year, so cubic interpolation works inside one file. With a 1800 s step, count = days * 48 + 5.
"""
from __future__ import annotations

import datetime
import json
import struct

import numpy as np

FORMAT_VERSION = 1
FRAME = "MOON_ME"
ABERRATION = "LT+S"
STEP_S_DEFAULT = 1800
PAD = 2
FIELDS = ["sun_ux", "sun_uy", "sun_uz", "sun_dist_km", "earth_x_km", "earth_y_km", "earth_z_km"]
N_FIELDS = len(FIELDS)
UTC = datetime.timezone.utc


def _jan1(year: int) -> datetime.datetime:
    return datetime.datetime(year, 1, 1, tzinfo=UTC)


def year_window(year: int, step_s: int = STEP_S_DEFAULT) -> tuple[datetime.datetime, int]:
    """Start time (UTC) and sample count of the file for `year`."""
    if 86400 % step_s != 0:
        raise ValueError("step must divide a day")
    start = _jan1(year) - datetime.timedelta(seconds=PAD * step_s)
    end = _jan1(year + 1) + datetime.timedelta(seconds=PAD * step_s)
    span = (end - start).total_seconds()
    return start, int(span // step_s) + 1


def sample_unix_seconds(year: int, step_s: int = STEP_S_DEFAULT) -> np.ndarray:
    """Unix seconds (integers, UTC, leap seconds ignored as in JavaScript time) of every sample in the file."""
    start, count = year_window(year, step_s)
    t0 = int(start.timestamp())
    return t0 + step_s * np.arange(count, dtype=np.int64)


def iso_utc(t: datetime.datetime) -> str:
    return t.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def make_header(year: int, step_s: int, kernels: list[str], generated_utc: str) -> dict:
    start, count = year_window(year, step_s)
    return {
        "format": FORMAT_VERSION,
        "year": year,
        "frame": FRAME,
        "step_s": step_s,
        "start_utc": iso_utc(start),
        "count": count,
        "fields": list(FIELDS),
        "aberration": ABERRATION,
        "kernels": list(kernels),
        "generated_utc": generated_utc,
    }


def pack(header: dict, samples: np.ndarray) -> bytes:
    """Serialise one file. `samples` must have shape [header['count'], 7]."""
    samples = np.asarray(samples)
    if samples.shape != (header["count"], N_FIELDS):
        raise ValueError(f"samples must have shape ({header['count']}, {N_FIELDS}), got {samples.shape}")
    if not np.isfinite(samples).all():
        raise ValueError("samples contain NaN or infinity")
    body = json.dumps(header, separators=(",", ":")).encode("utf-8")
    n = len(body)
    n += (-(4 + n)) % 4  # pad with spaces so that 4 + N is a multiple of 4
    body = body.ljust(n, b" ")
    return struct.pack("<I", n) + body + samples.astype("<f4").tobytes()


def unpack(data: bytes) -> tuple[dict, np.ndarray]:
    """Read one file back. Returns (header, float32 array [count][7])."""
    if len(data) < 4:
        raise ValueError("file too short")
    (n,) = struct.unpack_from("<I", data, 0)
    if (4 + n) % 4 != 0:
        raise ValueError("header length is not padded to a 4-byte boundary")
    header = json.loads(data[4 : 4 + n].decode("utf-8"))
    if header.get("format") != FORMAT_VERSION:
        raise ValueError(f"unsupported format {header.get('format')!r}")
    if header.get("fields") != FIELDS:
        raise ValueError("unexpected field list")
    count = header["count"]
    expected = 4 + n + count * N_FIELDS * 4
    if len(data) != expected:
        raise ValueError(f"file is {len(data)} bytes, expected {expected}")
    samples = np.frombuffer(data, dtype="<f4", count=count * N_FIELDS, offset=4 + n).reshape(count, N_FIELDS)
    return header, samples


def catmull_rom(p0, p1, p2, p3, u):
    """Uniform Catmull-Rom between p1 (u = 0) and p2 (u = 1). Works on numpy arrays."""
    return 0.5 * (
        2.0 * p1
        + (-p0 + p2) * u
        + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * u**2
        + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * u**3
    )


def sample_at(header: dict, samples: np.ndarray, t_unix_s: float) -> dict:
    """Interpolate at a time (Unix seconds, UTC) as the browser does (CONTRACTS section 2).

    Uses samples i0-1, i0, i0+1, i0+2 with Catmull-Rom on every channel, then re-normalises the Sun unit vector.
    """
    start = datetime.datetime.fromisoformat(header["start_utc"].replace("Z", "+00:00")).timestamp()
    step = header["step_s"]
    x = (t_unix_s - start) / step
    i0 = int(np.floor(x))
    u = x - i0
    if i0 - 1 < 0 or i0 + 2 >= header["count"]:
        raise ValueError("time is outside the interpolatable range of this file")
    p = [np.asarray(samples[i0 + k], dtype=np.float64) for k in (-1, 0, 1, 2)]
    v = catmull_rom(p[0], p[1], p[2], p[3], u)
    sun_unit = v[0:3] / np.linalg.norm(v[0:3])
    return {"sun_unit": sun_unit, "sun_dist_km": float(v[3]), "earth_km": v[4:7].copy()}
