"""Tests for tools/build_progress.py (task T0.7).

They read the real tracker and site catalogue, and skip themselves when either
file is absent (CI has no downloaded data, but both files are committed).
"""
import pathlib
import re
import sys

import pytest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import build_progress as bp  # noqa: E402

pytestmark = pytest.mark.skipif(
    not (bp.XLSX.exists() and bp.SITES.exists()),
    reason="tracker or data/sites.json not present",
)


@pytest.fixture(scope="module")
def built():
    tasks, phases, people = bp.load_tasks()
    sites = bp.load_sites()
    page = bp.render(tasks, phases, people, sites, generated="test")
    return tasks, phases, people, sites, page


def test_overall_count_matches_tracker(built):
    tasks, phases, people, sites, page = built
    done = sum(1 for t in tasks if t["status"] == "Done")
    assert f'{done}<small> / {len(tasks)} tasks done' in page


def test_stage_counts_match_tracker(built):
    tasks, phases, people, sites, page = built
    for p in phases:
        mine = [t for t in tasks if t["phase"] == p["phase"]]
        done = sum(1 for t in mine if t["status"] == "Done")
        assert f"{done} of {len(mine)} tasks done" in page


def test_person_counts_match_tracker(built):
    tasks, phases, people, sites, page = built
    s = bp.summarise(tasks, phases, people)
    assert sum(p["total"] for p in s["persons"]) == len(tasks)
    for p in s["persons"]:
        mine = [t for t in tasks if t["owner"] == p["owner"]]
        assert p["total"] == len(mine)
        assert f'{p["done"]}<span class="mono"> of {p["total"]} done' in page


def test_site_count_equals_sites_json(built):
    tasks, phases, people, sites, page = built
    assert f"{len(sites)} sites." in page
    assert len(re.findall(r'<li><b>\d+</b>', page)) == len(sites)
    # one marker per site on the world map
    world = bp.world_map(sites)
    assert world.count('class="mk ') == len(sites)


def test_every_site_shows_its_tier(built):
    tasks, phases, people, sites, page = built
    for x in sites:
        label = bp.TIER_LABEL.get(x["tier"], x["tier"])
        assert label in page, x["id"]


def test_geometric_sites_not_called_terrain_aware(built):
    tasks, phases, people, sites, page = built
    items = re.findall(r"<li><b>\d+</b>.*?</li>", page)
    for x, item in zip(sites, items):
        if x["tier"] == "geometric":
            assert "Terrain-aware" not in item, x["id"]


def test_no_banned_words(built):
    page = built[-1].lower()
    for word in bp.BANNED:
        assert word not in page, word


def test_page_is_self_contained(built):
    page = built[-1]
    assert "<script" not in page
    assert not re.search(r'(src|href)=["\']?(https?:)?//', page)
    assert "url(" not in page and "@import" not in page


def test_unverified_sites_are_stated(built):
    tasks, phases, people, sites, page = built
    n = sum(1 for x in sites if x.get("verified"))
    assert f"checked against their source: {n} of {len(sites)}" in page


def test_main_writes_file_and_missing_input_fails(tmp_path):
    out = tmp_path / "p.html"
    assert bp.main(["--out", str(out)]) == 0
    assert out.read_text(encoding="utf-8").startswith("<!DOCTYPE html>")
    assert bp.main(["--out", str(out), "--sites", str(tmp_path / "none.json")]) == 1


HOSTED = bp.ROOT / "web" / "public" / "progress.html"


@pytest.mark.skipif(not HOSTED.exists(), reason="hosted page web/public/progress.html not present")
def test_hosted_page_matches_tracker():
    """Warn (never fail) when the committed page is out of date (task T0.8)."""
    import warnings

    tasks, phases, people = bp.load_tasks()
    done = sum(1 for t in tasks if t["status"] == "Done")
    expected = f"{done}<small> / {len(tasks)} tasks done"
    if expected not in HOSTED.read_text(encoding="utf-8"):
        warnings.warn(
            "web/public/progress.html is out of date: run "
            "python tools/build_progress.py --out web/public/progress.html",
            UserWarning,
        )
