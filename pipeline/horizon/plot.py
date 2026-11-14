"""Plot horizon profiles as a plain SVG, no chart library (docs/Part09: pipeline dependencies are fixed).

    python -m pipeline.horizon.plot        # run from the repository root; writes pipeline/reports/horizon_profiles.svg

One panel per file in data/horizon/: azimuth 0 to 360 degrees (clockwise from north) along the bottom, horizon elevation up the side,
a dashed line at 0 degrees, and a hatched band wherever `valid` is 0 (no data, never drawn as a flat horizon).
"""
from __future__ import annotations

import html
import pathlib
import sys

from pipeline.horizon import profile as pf

ROOT = pathlib.Path(__file__).resolve().parent.parent.parent
HORIZON_DIR = ROOT / "data" / "horizon"
OUT_PATH = ROOT / "pipeline" / "reports" / "horizon_profiles.svg"

W, PANEL_H = 900, 200
ML, MR, MT, MB = 62, 20, 34, 34
BG, FG, MUTED, LINE, ZERO, HATCH = "#ffffff", "#1a1a1a", "#666666", "#b8860b", "#c1121f", "#999999"


def _nice_range(lo: float, hi: float) -> tuple[float, float]:
    lo, hi = min(lo, 0.0), max(hi, 0.0)
    pad = max(0.5, 0.1 * (hi - lo))
    import math

    return math.floor(lo - pad), math.ceil(hi + pad)


def panel_svg(doc: dict, y0: float) -> str:
    n, step = doc["n"], doc["az_step_deg"]
    elev, valid = doc["elevation_deg"], doc["valid"]
    lo, hi = _nice_range(min(elev), max(elev))
    pw, ph = W - ML - MR, PANEL_H - MT - MB

    def X(az):
        return ML + az / 360.0 * pw

    def Y(e):
        return y0 + MT + (hi - e) / (hi - lo) * ph

    out = [f'<g aria-label="{html.escape(doc["site_id"])} horizon">']
    out.append(f'<text x="{ML}" y="{y0 + 20}" fill="{FG}" font-size="14" font-weight="600">{html.escape(doc["site_id"])} '
               f'<tspan fill="{MUTED}" font-weight="400">({doc["lander_class"]} class, observer {doc["observer_height_m"]:g} m, '
               f'{doc["dem"]["resolution_m"]:g} m DEM, {sum(valid)} of {n} azimuths valid, horizon {min(elev):.2f} to {max(elev):.2f} deg)</tspan></text>')
    out.append(f'<rect x="{ML}" y="{y0 + MT}" width="{pw}" height="{ph}" fill="none" stroke="{MUTED}" stroke-width="0.5"/>')
    for e in range(int(lo), int(hi) + 1):
        if (hi - lo) <= 8 or e % 2 == 0:
            out.append(f'<line x1="{ML}" x2="{ML + pw}" y1="{Y(e):.1f}" y2="{Y(e):.1f}" stroke="#e6e6e6" stroke-width="0.5"/>')
            out.append(f'<text x="{ML - 6}" y="{Y(e) + 4:.1f}" fill="{MUTED}" font-size="11" text-anchor="end">{e}</text>')
    for az, label in ((0, "N 0"), (45, "45"), (90, "E 90"), (135, "135"), (180, "S 180"), (225, "225"), (270, "W 270"), (315, "315"), (360, "N 360")):
        out.append(f'<line x1="{X(az):.1f}" x2="{X(az):.1f}" y1="{y0 + MT}" y2="{y0 + MT + ph}" stroke="#e6e6e6" stroke-width="0.5"/>')
        out.append(f'<text x="{X(az):.1f}" y="{y0 + MT + ph + 15}" fill="{MUTED}" font-size="11" text-anchor="middle">{label}</text>')
    out.append(f'<text x="14" y="{y0 + MT + ph / 2}" fill="{MUTED}" font-size="11" text-anchor="middle" transform="rotate(-90 14 {y0 + MT + ph / 2})">horizon elevation (deg)</text>')
    out.append(f'<line x1="{ML}" x2="{ML + pw}" y1="{Y(0):.1f}" y2="{Y(0):.1f}" stroke="{ZERO}" stroke-width="1" stroke-dasharray="5 4"/>')
    # no-data bands
    i = 0
    while i < n:
        if valid[i] == 0:
            j = i
            while j < n and valid[j] == 0:
                j += 1
            out.append(f'<rect x="{X(i * step):.1f}" y="{y0 + MT}" width="{max(1.0, X(j * step) - X(i * step)):.1f}" height="{ph}" fill="url(#hatch)" opacity="0.8"/>')
            i = j
        else:
            i += 1
    # the profile, broken where data is missing
    seg: list[str] = []
    for k in range(n + 1):
        idx = k % n
        if valid[idx]:  # k = n is the wrap back to azimuth 0 drawn at 360, so the line reaches the right-hand border
            seg.append(f"{X(k * step):.1f},{Y(elev[idx]):.1f}")
        else:
            if len(seg) > 1:
                out.append(f'<polyline points="{" ".join(seg)}" fill="none" stroke="{LINE}" stroke-width="1.4" stroke-linejoin="round"/>')
            seg = []
    if len(seg) > 1:
        out.append(f'<polyline points="{" ".join(seg)}" fill="none" stroke="{LINE}" stroke-width="1.4"/>')
    out.append("</g>")
    return "\n".join(out)


def profiles_svg(docs: list[dict]) -> str:
    h = PANEL_H * len(docs) + 30
    head = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {h}" width="{W}" height="{h}" font-family="Inter, Arial, sans-serif">\n'
            f'<title>Horizon profiles, medium class, from data/horizon/</title>\n'
            f'<defs><pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" stroke="{HATCH}" stroke-width="2"/></pattern></defs>\n'
            f'<rect width="{W}" height="{h}" fill="{BG}"/>')
    body = "\n".join(panel_svg(d, 4 + i * PANEL_H) for i, d in enumerate(docs))
    foot = (f'<text x="{ML}" y="{h - 8}" fill="{MUTED}" font-size="11">Derived by CeyNova from NASA LOLA elevation data (20 m). Dashed red line: 0 degrees. '
            f'Hatched band: no data (never a flat horizon). Not a landing-safety assessment.</text>\n</svg>\n')
    return head + "\n" + body + "\n" + foot


def load_profiles(directory: pathlib.Path = HORIZON_DIR) -> list[dict]:
    return [pf.read_profile(p) for p in sorted(directory.glob("*_medium.json"))]


def main() -> int:
    docs = load_profiles()
    if not docs:
        print("no horizon files in data/horizon/")
        return 2
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(profiles_svg(docs), encoding="utf-8", newline="\n")
    print(f"Wrote {OUT_PATH.relative_to(ROOT)}: {len(docs)} panels")
    return 0


if __name__ == "__main__":
    sys.exit(main())
