"""Tests for pipeline/ephemeris/format.py (CONTRACTS section 2). Made-up data only; runs in CI."""
import datetime
import json
import struct

import numpy as np
import pytest

from pipeline.ephemeris import format as ef

UTC = datetime.timezone.utc


def fake_samples(count):
    rng = np.random.default_rng(1)
    s = rng.normal(size=(count, 7))
    s[:, 0:3] /= np.linalg.norm(s[:, 0:3], axis=1, keepdims=True)
    s[:, 3] = 1.5e8
    return s


# ------------------------------------------------------------------ window
@pytest.mark.parametrize("year, days", [(2023, 365), (2024, 366), (2100, 365), (2000, 366)])
def test_count_is_days_times_48_plus_5(year, days):
    _, count = ef.year_window(year)
    assert count == days * 48 + 5


def test_window_starts_two_samples_before_new_year():
    start, _ = ef.year_window(2025)
    assert start == datetime.datetime(2024, 12, 31, 23, 0, tzinfo=UTC)


def test_window_ends_two_samples_after_next_new_year():
    t = ef.sample_unix_seconds(2024)
    end = datetime.datetime.fromtimestamp(int(t[-1]), UTC)
    assert end == datetime.datetime(2025, 1, 1, 1, 0, tzinfo=UTC)


def test_sample_times_are_exactly_one_step_apart():
    t = ef.sample_unix_seconds(2026)
    assert set(np.diff(t)) == {1800}
    assert len(t) == ef.year_window(2026)[1]


def test_600_second_step_has_the_same_padding_rule():
    start, count = ef.year_window(2025, 600)
    assert start == datetime.datetime(2024, 12, 31, 23, 40, tzinfo=UTC)
    assert count == 365 * 144 + 5


def test_step_must_divide_a_day():
    with pytest.raises(ValueError):
        ef.year_window(2025, 700)


# ------------------------------------------------------------------ file layout
def make(year=2025, kernels=("a.bsp", "b.tf")):
    h = ef.make_header(year, 1800, list(kernels), "2026-11-14T00:00:00Z")
    return h, fake_samples(h["count"])


def test_header_has_exactly_the_contract_keys():
    h, _ = make()
    assert set(h) == {"format", "year", "frame", "step_s", "start_utc", "count", "fields", "aberration", "kernels", "generated_utc"}
    assert h["frame"] == "MOON_ME" and h["aberration"] == "LT+S" and h["format"] == 1
    assert h["start_utc"] == "2024-12-31T23:00:00Z"
    assert h["fields"] == ["sun_ux", "sun_uy", "sun_uz", "sun_dist_km", "earth_x_km", "earth_y_km", "earth_z_km"]


def test_pack_layout_length_padding_and_endianness():
    h, s = make()
    data = ef.pack(h, s)
    (n,) = struct.unpack_from("<I", data, 0)
    assert (4 + n) % 4 == 0
    assert json.loads(data[4 : 4 + n].decode())["year"] == 2025
    assert len(data) == 4 + n + h["count"] * 7 * 4
    # first float32 of the array, read little-endian by hand
    (first,) = struct.unpack_from("<f", data, 4 + n)
    assert first == pytest.approx(float(np.float32(s[0, 0])))


def test_round_trip_returns_float32_values():
    h, s = make()
    h2, s2 = ef.unpack(ef.pack(h, s))
    assert h2 == h
    assert s2.dtype == np.dtype("<f4")
    assert np.array_equal(s2, s.astype(np.float32))


def test_header_padding_covers_every_length_remainder():
    for k in range(4):
        kernels = ["x" * (10 + k)]
        h, s = make(kernels=kernels)
        data = ef.pack(h, s)
        (n,) = struct.unpack_from("<I", data, 0)
        assert (4 + n) % 4 == 0
        assert ef.unpack(data)[0]["kernels"] == kernels


def test_pack_rejects_wrong_shape_and_nan():
    h, s = make()
    with pytest.raises(ValueError):
        ef.pack(h, s[:-1])
    s[5, 3] = np.nan
    with pytest.raises(ValueError):
        ef.pack(h, s)


def test_unpack_rejects_truncated_or_wrong_format():
    h, s = make()
    data = ef.pack(h, s)
    with pytest.raises(ValueError):
        ef.unpack(data[:-4])
    with pytest.raises(ValueError):
        ef.unpack(b"\x00")
    bad = dict(h, format=2)
    with pytest.raises(ValueError):
        ef.unpack(ef.pack(bad, s))


# ------------------------------------------------------------------ interpolation
def test_catmull_rom_passes_through_the_nodes():
    p = [np.array(v) for v in (1.0, 4.0, 9.0, 2.0)]
    assert ef.catmull_rom(*p, 0.0) == pytest.approx(4.0)
    assert ef.catmull_rom(*p, 1.0) == pytest.approx(9.0)


def test_catmull_rom_reproduces_a_quadratic_exactly():
    f = lambda x: 3.0 * x**2 - 2.0 * x + 5.0
    p = [np.array(f(x)) for x in (0.0, 1.0, 2.0, 3.0)]
    for u in (0.1, 0.5, 0.9):
        assert ef.catmull_rom(*p, u) == pytest.approx(f(1.0 + u))


def _linear_file():
    """A file whose channels are linear in time, so interpolation must be exact."""
    h = ef.make_header(2025, 1800, ["k"], "2026-01-01T00:00:00Z")
    i = np.arange(h["count"], dtype=np.float64)
    s = np.zeros((h["count"], 7))
    s[:, 0] = 1.0  # sun unit along +x
    s[:, 1] = 1e-3 * i  # ... plus a drift in y (renormalised on read)
    s[:, 3] = 1.5e8 + 10.0 * i
    s[:, 4] = 3.8e5 + 100.0 * i
    s[:, 5] = -2.0e5 + 50.0 * i
    s[:, 6] = 1000.0 - 5.0 * i
    return h, s


def test_sample_at_a_node_equals_that_sample():
    h, s = _linear_file()
    t = datetime.datetime(2025, 1, 1, 12, 0, tzinfo=UTC).timestamp()
    i = int((t - datetime.datetime(2024, 12, 31, 23, tzinfo=UTC).timestamp()) / 1800)
    got = ef.sample_at(h, s, t)
    assert got["sun_dist_km"] == pytest.approx(s[i, 3])
    assert np.allclose(got["earth_km"], s[i, 4:7])


def test_sample_at_half_step_of_linear_data_is_the_midpoint():
    h, s = _linear_file()
    t = datetime.datetime(2025, 1, 1, 12, 15, tzinfo=UTC).timestamp()  # half way between two samples
    i = int((t - datetime.datetime(2024, 12, 31, 23, tzinfo=UTC).timestamp()) // 1800)
    got = ef.sample_at(h, s, t)
    assert got["sun_dist_km"] == pytest.approx(0.5 * (s[i, 3] + s[i + 1, 3]))
    assert np.allclose(got["earth_km"], 0.5 * (s[i, 4:7] + s[i + 1, 4:7]))


def test_sun_unit_is_renormalised():
    h, s = _linear_file()
    t = datetime.datetime(2025, 3, 3, 3, 7, tzinfo=UTC).timestamp()
    assert np.linalg.norm(ef.sample_at(h, s, t)["sun_unit"]) == pytest.approx(1.0, abs=1e-12)


def test_sample_at_outside_the_interpolatable_range_is_an_error():
    h, s = _linear_file()
    early = datetime.datetime(2024, 12, 31, 23, 0, tzinfo=UTC).timestamp()  # first sample: no i0-1
    late = datetime.datetime(2026, 1, 1, 0, 45, tzinfo=UTC).timestamp()  # needs i0+2 beyond the end
    with pytest.raises(ValueError):
        ef.sample_at(h, s, early)
    with pytest.raises(ValueError):
        ef.sample_at(h, s, late)


def test_the_whole_year_is_interpolatable():
    h, s = _linear_file()
    first = datetime.datetime(2025, 1, 1, 0, 0, tzinfo=UTC).timestamp()
    last = datetime.datetime(2026, 1, 1, 0, 0, tzinfo=UTC).timestamp()
    ef.sample_at(h, s, first)
    ef.sample_at(h, s, last)
