#!/usr/bin/env python3
"""Build the CeyNova team progress page (task T0.7).

Reads docs/CeyNova_Tasks.xlsx and data/sites.json and writes ONE self-contained
page, dist/progress.html: inline CSS and SVG, no JavaScript, no libraries, no
network requests. Every number on the page is read from those two files.

Run from anywhere:  python tools/build_progress.py [--out PATH]
Needs openpyxl (the same virtual environment as tools/update_task.py).
"""
import argparse
import datetime
import html
import json
import math
import pathlib
import sys

from openpyxl import load_workbook

ROOT = pathlib.Path(__file__).resolve().parent.parent
XLSX = ROOT / "docs" / "CeyNova_Tasks.xlsx"
SITES = ROOT / "data" / "sites.json"
OUT = ROOT / "dist" / "progress.html"

OWNERS = ("P1", "P2", "P3", "P4")
STATUSES = ("Done", "In review", "In progress", "Blocked", "Not started")

# Words CLAUDE.md section 4 forbids. The page must never contain them.
BANNED = ("sunlit", "power available", "communication", "best site", "landing safe")

TIER_LABEL = {
    "terrain_20m": "Terrain-aware, 20 m DEM",
    "terrain_60m": "Terrain-aware, 60 m DEM",
    "terrain_80m": "Terrain-aware, 80 m DEM",
    "geometric": "Geometric (flat horizon, no terrain)",
}


def esc(value):
    return html.escape(str(value), quote=True)


# ---------------------------------------------------------------- loading

def load_tasks(path=XLSX):
    """Return (tasks, phases, people) from the tracker, or raise FileNotFoundError."""
    if not pathlib.Path(path).exists():
        raise FileNotFoundError(path)
    wb = load_workbook(path, data_only=False)
    ws = wb["Tasks"]
    head = [c.value for c in ws[1]]
    col = {name: i for i, name in enumerate(head)}
    tasks = []
    for row in ws.iter_rows(min_row=2, values_only=True):
        if not row[0]:
            continue
        tasks.append({
            "id": row[col["ID"]],
            "phase": int(row[col["Phase"]]),
            "name": row[col["Task"]],
            "owner": row[col["Owner"]],
            "status": row[col["Status"]] or "Not started",
        })
    phases = [
        {"phase": int(r[0]), "name": r[1], "delivers": r[2]}
        for r in wb["Phases"].iter_rows(min_row=2, values_only=True)
        if r[0] is not None
    ]
    people = {
        r[0]: r[1]
        for r in wb["People"].iter_rows(min_row=2, values_only=True)
        if r[0] in OWNERS
    }
    return tasks, phases, people


def load_sites(path=SITES):
    if not pathlib.Path(path).exists():
        raise FileNotFoundError(path)
    return json.loads(pathlib.Path(path).read_text(encoding="utf-8"))


# ---------------------------------------------------------------- numbers

def summarise(tasks, phases, people):
    total = len(tasks)
    done = sum(1 for t in tasks if t["status"] == "Done")
    by_status = {s: sum(1 for t in tasks if t["status"] == s) for s in STATUSES}
    stages = []
    for p in phases:
        mine = [t for t in tasks if t["phase"] == p["phase"]]
        d = sum(1 for t in mine if t["status"] == "Done")
        stages.append({**p, "total": len(mine), "done": d})
    persons = []
    for o in OWNERS:
        mine = [t for t in tasks if t["owner"] == o]
        persons.append({
            "owner": o,
            "role": (people.get(o) or "").replace(" (you)", ""),
            "total": len(mine),
            "done": sum(1 for t in mine if t["status"] == "Done"),
            "active": sum(1 for t in mine if t["status"] in ("In progress", "In review")),
        })
    return {"total": total, "done": done, "by_status": by_status,
            "stages": stages, "persons": persons}


def pct(done, total):
    return 0 if total == 0 else round(100 * done / total)


# ---------------------------------------------------------------- map

def world_map(sites):
    """Equirectangular map, 2 px per degree. Markers are numbered like the list."""
    w, h = 720, 360
    out = [f'<svg viewBox="-16 -12 {w + 32} {h + 28}" role="img" aria-label="Catalogue sites on the Moon by latitude and east longitude">']
    for lon in range(-180, 181, 30):
        x = (lon + 180) * 2
        out.append(f'<line class="grid" x1="{x}" y1="0" x2="{x}" y2="{h}"/>')
        out.append(f'<text class="axis" x="{x + 3}" y="{h - 4}">{lon}°</text>')
    for lat in range(-90, 91, 30):
        y = (90 - lat) * 2
        out.append(f'<line class="grid" x1="0" y1="{y}" x2="{w}" y2="{y}"/>')
        out.append(f'<text class="axis" x="3" y="{max(y - 3, 10)}">{lat}°</text>')
    for i, s in enumerate(sites, 1):
        x = (s["lon_deg_east"] + 180) * 2
        y = (90 - s["lat_deg"]) * 2
        out.append(marker(x, y, i, s["tier"]))
    out.append("</svg>")
    return "".join(out)


def polar_map(sites, limit_lat=-75.0):
    """South-pole view, azimuthal equidistant, out to limit_lat. 0 E at the top."""
    size, c, rad = 360, 180, 140
    span = limit_lat + 90.0
    out = [f'<svg viewBox="0 0 {size} {size}" role="img" aria-label="Sites near the lunar south pole, seen from above the pole">']
    for lat in (-89, -85, -80, -75):
        r = rad * (lat + 90) / span
        out.append(f'<circle class="grid" cx="{c}" cy="{c}" r="{r:.1f}" fill="none"/>')
        out.append(f'<text class="axis" x="{c + 3}" y="{c - r + 10:.1f}">{lat}°</text>')
    for lon, label in ((0, "0°E"), (90, "90°E"), (180, "180°"), (270, "90°W")):
        a = math.radians(lon)
        out.append(f'<line class="grid" x1="{c}" y1="{c}" x2="{c + rad * math.sin(a):.1f}" y2="{c - rad * math.cos(a):.1f}"/>')
        lx = c + (rad + 14) * math.sin(a)
        ly = c - (rad + 14) * math.cos(a) + 4
        out.append(f'<text class="axis mid" x="{lx:.1f}" y="{ly:.1f}">{label}</text>')
    for i, s in enumerate(sites, 1):
        if s["lat_deg"] > limit_lat:
            continue
        r = rad * (s["lat_deg"] + 90) / span
        a = math.radians(s["lon_deg_east"])
        out.append(marker(c + r * math.sin(a), c - r * math.cos(a), i, s["tier"]))
    out.append("</svg>")
    return "".join(out)


def marker(x, y, n, tier):
    cls = "terrain" if tier.startswith("terrain") else "geom"
    return (f'<g class="mk {cls}"><circle cx="{x:.1f}" cy="{y:.1f}" r="8"/>'
            f'<text x="{x:.1f}" y="{y + 3.5:.1f}" class="mid">{n}</text></g>')


# ---------------------------------------------------------------- page

CSS = """
:root{--bg:#000;--text:#F2F2F2;--muted:#8E8E93;--red:#C1121F;--line:rgba(255,255,255,.14);--faint:rgba(255,255,255,.28)}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font:300 16px/1.5 Inter,system-ui,-apple-system,"Segoe UI",sans-serif}
.mono{font-family:"JetBrains Mono",ui-monospace,SFMono-Regular,Menlo,monospace;text-transform:uppercase;letter-spacing:.24em;font-size:11px;color:var(--muted)}
main{max-width:1100px;margin:0 auto;padding:56px 24px 80px}
.tick{width:66px;height:5px;background:var(--red);margin-bottom:22px}
h1{font-weight:200;font-size:clamp(28px,5vw,64px);letter-spacing:.42em;margin:0 0 6px;text-transform:uppercase}
h2{font-weight:300;font-size:13px;letter-spacing:.3em;text-transform:uppercase;color:var(--muted);margin:64px 0 20px;font-family:"JetBrains Mono",ui-monospace,monospace}
.hero{display:flex;flex-wrap:wrap;align-items:baseline;gap:8px 28px;margin-top:40px}
.big{font-weight:200;font-size:clamp(56px,11vw,128px);line-height:1}
.big small{font-size:.35em;color:var(--muted);letter-spacing:.1em}
.bar{height:6px;background:var(--line);position:relative;overflow:hidden}
.bar i{position:absolute;inset:0 auto 0 0;background:var(--red);animation:grow 1.2s ease-out both}
@keyframes grow{from{width:0!important}}
.pipe{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:14px}
.stage{border:1px solid var(--line);padding:16px 16px 18px;position:relative}
.stage .n{color:var(--faint)}
.stage h3{font-weight:300;font-size:18px;margin:6px 0 8px}
.stage p{color:var(--muted);font-size:13px;margin:0 0 14px;min-height:5.2em}
.stage.lit{border-color:var(--red)}
.stage .cnt{margin-top:8px}
.cols{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,1fr);gap:28px}
@media(max-width:820px){.cols{grid-template-columns:1fr}}
svg{width:100%;height:auto;display:block;border:1px solid var(--line)}
svg .grid{stroke:var(--line);stroke-width:1}
svg .axis{fill:var(--faint);font:9px "JetBrains Mono",ui-monospace,monospace}
svg .mid{text-anchor:middle}
svg .mk text{font:700 10px Inter,system-ui,sans-serif;text-anchor:middle}
svg .mk.terrain circle{fill:var(--red);stroke:#000;stroke-width:1.5}
svg .mk.terrain text{fill:#fff}
svg .mk.geom circle{fill:#000;stroke:var(--text);stroke-width:1.5}
svg .mk.geom text{fill:var(--text)}
ol.sites{list-style:none;margin:20px 0 0;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:2px 28px}
ol.sites li{display:flex;gap:12px;padding:8px 0;border-bottom:1px solid var(--line);font-size:14px}
ol.sites b{font-weight:500;min-width:1.6em;color:var(--red)}
ol.sites span{color:var(--muted);font-size:12px;display:block}
.legend{display:flex;flex-wrap:wrap;gap:18px;margin:14px 0 0}
.legend i{display:inline-block;width:12px;height:12px;border-radius:50%;margin-right:8px;vertical-align:-1px}
.legend .t{background:var(--red)}.legend .g{border:1.5px solid var(--text)}
.people{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:14px}
.person{border:1px solid var(--line);padding:16px}
.person .who{font-size:34px;font-weight:200}
.person p{color:var(--muted);font-size:13px;margin:4px 0 14px;min-height:3em}
.shipped{columns:2 340px;column-gap:28px;padding:0;margin:0;list-style:none}
.shipped li{break-inside:avoid;padding:6px 0;border-bottom:1px solid var(--line);font-size:14px}
.shipped em{font-style:normal;color:var(--red);margin-right:10px;font-family:"JetBrains Mono",ui-monospace,monospace;font-size:12px}
.note{color:var(--muted);font-size:13px;max-width:70ch}
footer{margin-top:72px;color:var(--faint)}
@media(prefers-reduced-motion:reduce){.bar i{animation:none}}
"""


def render(tasks, phases, people, sites, generated=None):
    s = summarise(tasks, phases, people)
    generated = generated or datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    overall = pct(s["done"], s["total"])
    in_flight = s["by_status"]["In progress"] + s["by_status"]["In review"]

    stages = []
    for i, st in enumerate(s["stages"]):
        p = pct(st["done"], st["total"])
        lit = " lit" if st["done"] > 0 else ""
        stages.append(
            f'<div class="stage{lit}"><div class="mono n">Stage {st["phase"]}</div>'
            f'<h3>{esc(st["name"])}</h3><p>{esc(st["delivers"])}</p>'
            f'<div class="bar"><i style="width:{p}%"></i></div>'
            f'<div class="mono cnt">{st["done"]} of {st["total"]} tasks done</div></div>')

    n_terrain = sum(1 for x in sites if x["tier"].startswith("terrain"))
    n_verified = sum(1 for x in sites if x.get("verified"))
    site_items = []
    for i, x in enumerate(sites, 1):
        tier = TIER_LABEL.get(x["tier"], x["tier"])
        site_items.append(
            f'<li><b>{i}</b><div>{esc(x["name"])}'
            f'<span>{x["lat_deg"]:.4f}°, {x["lon_deg_east"]:.4f}°E · {esc(x["coord_kind"])} · {esc(tier)}</span></div></li>')

    people_html = []
    for p in s["persons"]:
        people_html.append(
            f'<div class="person"><div class="mono">{esc(p["owner"])}</div>'
            f'<div class="who">{p["done"]}<span class="mono"> of {p["total"]} done</span></div>'
            f'<p>{esc(p["role"])}</p>'
            f'<div class="bar"><i style="width:{pct(p["done"], p["total"])}%"></i></div>'
            f'<div class="mono cnt" style="margin-top:8px">{p["active"]} in flight</div></div>')

    shipped = [t for t in tasks if t["status"] == "Done"]
    shipped_html = "".join(f'<li><em>{esc(t["id"])}</em>{esc(t["name"])}</li>' for t in shipped)

    return f"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>CeyNova: progress</title><style>{CSS}</style></head>
<body><main>
<div class="tick"></div>
<h1>CeyNova</h1>
<div class="mono">Lunar Landing Site Navigator · team progress</div>

<div class="hero">
  <div class="big">{s["done"]}<small> / {s["total"]} tasks done</small></div>
  <div class="mono">{overall}% of the plan · {in_flight} in flight</div>
</div>
<div class="bar" style="margin-top:18px"><i style="width:{overall}%"></i></div>

<h2>The path to the finished app</h2>
<div class="pipe">{"".join(stages)}</div>

<h2>Sites in the catalogue</h2>
<div class="cols">
  <div>{world_map(sites)}</div>
  <div>{polar_map(sites)}</div>
</div>
<div class="legend mono">
  <span><i class="t"></i>Terrain-aware tier ({n_terrain})</span>
  <span><i class="g"></i>Geometric tier, flat horizon ({len(sites) - n_terrain})</span>
</div>
<ol class="sites">{"".join(site_items)}</ol>
<p class="note">{len(sites)} sites. Coordinates checked against their source: {n_verified} of {len(sites)}
(the catalogue marks every site unverified until P1 checks it). The right-hand view looks down on the
south pole with 0°E at the top. Geometric sites carry no terrain; their results use a flat horizon and are labelled that way.</p>

<h2>The team</h2>
<div class="people">{"".join(people_html)}</div>

<h2>Shipped so far</h2>
<ul class="shipped">{shipped_html}</ul>

<footer class="mono">Built {esc(generated)} from docs/CeyNova_Tasks.xlsx and data/sites.json. Nothing on this page is typed in by hand.</footer>
</main></body></html>
"""


def main(argv=None):
    ap = argparse.ArgumentParser(description="Build the CeyNova team progress page.")
    ap.add_argument("--out", default=str(OUT), help="output file (default dist/progress.html)")
    ap.add_argument("--xlsx", default=str(XLSX))
    ap.add_argument("--sites", default=str(SITES))
    args = ap.parse_args(argv)
    try:
        tasks, phases, people = load_tasks(args.xlsx)
        sites = load_sites(args.sites)
    except FileNotFoundError as e:
        print(f"Missing input: {e}", file=sys.stderr)
        return 1
    out = pathlib.Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(render(tasks, phases, people, sites), encoding="utf-8")
    print(f"Wrote {out} ({len(tasks)} tasks, {len(sites)} sites)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
