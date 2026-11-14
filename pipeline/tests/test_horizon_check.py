"""Guards the numbers that docs/Part03 and docs/Part04 quote from pipeline/horizon/check.py (T1.5). Needs the real DEMs; skips without them."""
import pytest

from pipeline.horizon import check as ck

HAVE_DEMS = ck.DEM_20.exists() and ck.DEM_80.exists() and ck.DEM_20.stat().st_size == 2_696_082_051 and ck.DEM_80.stat().st_size == 189_158_392
pytestmark = pytest.mark.skipif(not HAVE_DEMS, reason="needs the 20 m and 80 m LOLA DEMs (docs/Prerequisites.md section 3)")


@pytest.fixture(scope="module")
def result():
    return ck.run()


def test_a_full_horizon_reads_a_small_fraction_of_the_20m_dem(result):
    f = result["full_20m"]
    assert f["valid"] == f["n"] == 720
    assert f["cells"] < 0.05 * f["dem_cells"]  # the specs say 1.7 percent
    assert [b[0] for b in f["bands"]] == [1, 2, 4, 8]


def test_overviews_change_the_horizon_by_much_less_than_the_margin(result):
    assert result["overview"]["max"] < 0.05  # the specs say 0.007 degrees; the 20 m margin is 0.25
    assert result["overview"]["cells_overview"] < 0.6 * result["overview"]["cells_full"]


def test_the_dem_data_ends_at_80s_on_the_axes_and_continues_elsewhere(result):
    for lon in (0.0, 90.0, 180.0, -90.0):
        last, bad = result["scan_20"][lon]
        assert -80.1 < last <= -79.99 and bad is not None
    assert result["scan_20"][29.1957][0] > -79.0  # past the 80 S circle
    assert result["scan_20"][45.0][0] > -77.0


def test_there_is_no_gap_or_step_across_the_80s_circle(result):
    assert all(g["nan"] == 0.0 for g in result["rings"])
    inside = next(g for g in result["rings"] if g["from_km"] == 280)
    outside = next(g for g in result["rings"] if g["from_km"] == 304)
    assert abs(inside["slope"] - outside["slope"]) < 2.0


def test_edge_sites_behave_as_part03_now_says(result):
    for dem in ("edge_80", "edge_20"):
        e = result[dem]
        assert e["IM-2 touchdown (docs: LROC)"].valid.all()
        assert e["Shackleton rim point (T1.2)"].valid.all()
        assert e["IM-1 touchdown (docs: LROC/NASA)"].partial and e["IM-1 touchdown (docs: LROC/NASA)"].valid.sum() == 367
        assert e["80.5 S, 0 E (inside the circle, 15 km from its edge)"].valid.sum() == 383


def test_the_two_independent_height_products_agree_at_the_rim_point(result):
    if "height_5m" in result:
        assert abs(result["height_5m"] - result["full_20m"]["site_height"]) < 1.5


def test_the_report_renders_every_section(result):
    text = ck.render_report(result)
    for heading in ("## 1.", "## 2.", "## 3.", "## 4.", "## 5."):
        assert heading in text
