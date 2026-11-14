"""Tests for pipeline/horizons.py on small made-up data (run in CI)."""
import datetime

import pytest

from pipeline import horizons as hz


SAMPLE = """\
$$SOE
 2026-Nov-09 12:00:00.000  i  287.094975  69.486566  6632.193  3.9674413140E+05   0.0333350
 2026-Nov-09 12:30:00.000 *i   92.449235 -68.021504  1941.843  1.4779662875E+08  -0.4101284
$$EOE
"""


def test_parse_rows_with_and_without_flags():
    rows = hz.parse_observer_table(SAMPLE)
    assert len(rows) == 2
    assert rows[0].az_deg == 287.094975
    assert rows[0].el_deg == 69.486566
    assert rows[0].ang_diam_arcsec == 6632.193
    assert rows[0].range_km == pytest.approx(396744.13140)
    assert rows[1].el_deg == -68.021504
    assert rows[1].range_rate_km_s == -0.4101284
    assert rows[0].time_tag == "2026-Nov-09 12:00:00.000"


def test_parse_row_with_no_flags():
    text = "$$SOE\n 2026-Nov-09 12:00:00.000     10.000000   5.000000   100.000  1.0000000000E+05   0.0000000\n$$EOE\n"
    assert hz.parse_observer_table(text)[0].az_deg == 10.0


def test_parse_rejects_text_without_a_table():
    with pytest.raises(ValueError):
        hz.parse_observer_table("No ephemeris for target")


def test_parse_rejects_a_malformed_row():
    with pytest.raises(ValueError):
        hz.parse_observer_table("$$SOE\n 2026-Nov-09 12:00:00.000 abc def ghi jkl mno\n$$EOE\n")


def test_utc_to_jd_known_values():
    assert hz.utc_to_jd(datetime.datetime(2000, 1, 1, 12, 0, tzinfo=datetime.timezone.utc)) == pytest.approx(2451545.0)
    assert hz.utc_to_jd(datetime.datetime(2026, 11, 9, 12, 0, tzinfo=datetime.timezone.utc)) == pytest.approx(2461354.0)


def test_utc_to_jd_rejects_naive_times():
    with pytest.raises(ValueError):
        hz.utc_to_jd(datetime.datetime(2026, 1, 1))


def test_build_params_uses_the_confirmed_syntax():
    t = [datetime.datetime(2026, 11, 9, 12, 0, tzinfo=datetime.timezone.utc)]
    p = hz.build_params("earth", 23.47314, 0.67416, 0.0, t)
    assert p["COMMAND"] == "'399'"
    assert p["CENTER"] == "'coord@301'"
    assert p["COORD_TYPE"] == "'GEODETIC'"
    assert p["SITE_COORD"].startswith("'23.47314000,0.67416000,")  # east longitude first, then latitude
    assert p["QUANTITIES"] == "'4,13,20'"
    assert p["TLIST"] == "'2461354.000000000'"


def test_build_params_rejects_unknown_body_and_empty_times():
    t = [datetime.datetime(2026, 11, 9, tzinfo=datetime.timezone.utc)]
    with pytest.raises(ValueError):
        hz.build_params("mars", 0, 0, 0, t)
    with pytest.raises(ValueError):
        hz.build_params("sun", 0, 0, 0, [])


def test_cache_path_depends_on_the_query():
    t = [datetime.datetime(2026, 11, 9, 12, tzinfo=datetime.timezone.utc)]
    a = hz.cache_path(hz.build_params("sun", 1.0, 2.0, 0.0, t), "x")
    b = hz.cache_path(hz.build_params("sun", 1.0, 2.5, 0.0, t), "x")
    assert a != b
    assert a == hz.cache_path(hz.build_params("sun", 1.0, 2.0, 0.0, t), "x")
