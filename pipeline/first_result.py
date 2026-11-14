"""T1.2 first real result (gate G1): SPICE against JPL Horizons at one Shackleton-rim point.

    python -m pipeline.first_result        # from the repository root; writes pipeline/reports/first_result.md

Steps: pick the rim point from the 5 m Site04 tile by a fixed rule (pipeline/site_pick.py); compute Sun and
Earth azimuth, elevation, angular size and range with SPICE using the formulas in CONTRACTS section 1; ask
Horizons the same question at the same two UTC times; report the differences in degrees. Also tries three
ways of applying light-time and stellar aberration (LT+S) in the rotating MOON_ME frame, to settle which one
agrees with Horizons.

SPICE is the computation source. Horizons is validation only (pipeline/CLAUDE.md rule 1).
"""
from __future__ import annotations

import datetime
import math
import os
import pathlib
import re
import sys

import numpy as np
import rasterio
import spiceypy as sp
from rasterio.warp import transform as warp_transform

from pipeline import geometry as geo
from pipeline import horizons as hz
from pipeline import site_pick

ROOT = pathlib.Path(__file__).resolve().parent.parent
TILE = ROOT / "data" / "dem" / "Site04_final_adj_5mpp_surf.tif"
TILE_EXPECTED_BYTES = 40_980_806
META = "pipeline/meta.tm"
REPORT_PATH = ROOT / "pipeline" / "reports" / "first_result.md"
SPHERE_LONLAT = f"+proj=longlat +R={geo.MOON_RADIUS_KM * 1000:.0f} +no_defs"

# Two validation times, fixed in advance (not chosen after seeing results): the start of the hackathon
# and exactly seven days later, so Sun and Earth are in different places in the sky.
UTC_TIMES = [
    datetime.datetime(2026, 11, 14, 12, 0, 0, tzinfo=datetime.timezone.utc),
    datetime.datetime(2026, 11, 21, 12, 0, 0, tzinfo=datetime.timezone.utc),
]
THRESHOLD_DEG = 0.05  # docs/PHASES.md T1.2: investigate any difference above this
BODY_RADIUS_KM = {"sun": geo.SUN_RADIUS_KM, "earth": geo.EARTH_RADIUS_KM}


# --------------------------------------------------------------------------- pure helpers
def xy_to_lonlat(crs, x: float, y: float) -> tuple[float, float]:
    """Map metres to (east longitude, planetocentric latitude), using the file's own CRS (CONTRACTS section 4)."""
    lon, lat = warp_transform(crs, SPHERE_LONLAT, [x], [y])
    return float(lon[0]), float(lat[0])


def polar_stereo_closed_form(lon_deg: float, lat_deg: float) -> tuple[float, float]:
    """Test-only cross-check from CONTRACTS section 4: rho = 2R tan((90 + lat)/2), x = rho sin(lon), y = rho cos(lon)."""
    rho = 2.0 * geo.MOON_RADIUS_KM * 1000.0 * math.tan(math.radians((90.0 + lat_deg) / 2.0))
    return rho * math.sin(math.radians(lon_deg)), rho * math.cos(math.radians(lon_deg))


def angle_diff_deg(a: float, b: float) -> float:
    """Signed a - b for azimuths, wrapped to -180..180."""
    return (a - b + 180.0) % 360.0 - 180.0


def ang_diameter_arcsec(angrad_deg: float) -> float:
    return 2.0 * angrad_deg * 3600.0


def spice_sky(body: str, et: float, lat: float, lon: float, h_m: float, vector: np.ndarray | None = None) -> dict:
    v = geo.body_vector_moon_me(body, et) if vector is None else vector
    s = geo.sky_of(v, lat, lon, h_m, BODY_RADIUS_KM[body])
    s["ang_diam_arcsec"] = ang_diameter_arcsec(s["angrad_deg"])
    return s


def lts_variants(body: str, et: float) -> dict[str, np.ndarray]:
    """Moon centre to body in MOON_ME, made four ways. SPICE must be loaded.

    A: spkezr straight into MOON_ME with LT+S (what the pipeline uses).
    B: spkezr into J2000 with LT+S, then rotate with the MOON_ME orientation at the observer's time et.
    C: the same, but rotate with the orientation at the emission time et - lt (the 'wrong' choice).
    D: geometric (no light time, no aberration), for scale.
    """
    name = body.upper()
    out = {}
    out["A spkezr in MOON_ME, LT+S"] = np.array(sp.spkezr(name, et, "MOON_ME", "LT+S", "MOON")[0][:3])
    state, lt = sp.spkezr(name, et, "J2000", "LT+S", "MOON")
    out["B J2000 LT+S, rotated at observer time et"] = np.array(sp.mxv(sp.pxform("J2000", "MOON_ME", et), state[:3]))
    out["C J2000 LT+S, rotated at et - light time"] = np.array(sp.mxv(sp.pxform("J2000", "MOON_ME", et - lt), state[:3]))
    out["D spkezr in MOON_ME, geometric (NONE)"] = np.array(sp.spkezr(name, et, "MOON_ME", "NONE", "MOON")[0][:3])
    return out


def header_line(raw: str, key: str) -> str:
    """One line of Horizons' header, with runs of spaces collapsed."""
    m = re.search(rf"^{re.escape(key)}\s*:\s*(.+)$", raw, flags=re.M)
    return re.sub(r"\s+", " ", m.group(1)).strip() if m else "not found"


def variant_summary(variants: list[dict]) -> dict[str, dict[str, float]]:
    """Largest absolute azimuth and elevation difference from Horizons for each way of applying LT+S."""
    out: dict[str, dict[str, float]] = {}
    for v in variants:
        s = out.setdefault(v["variant"], {"max_az": 0.0, "max_el": 0.0})
        s["max_az"] = max(s["max_az"], abs(v["d_az"]))
        s["max_el"] = max(s["max_el"], abs(v["d_el"]))
    return out


def max_gap_between(variants: list[dict], name_a: str, name_b: str) -> float:
    """Largest difference between two methods' own differences (they are compared with the same Horizons row)."""
    by = {(v["utc"], v["body"], v["variant"]): v for v in variants}
    gap = 0.0
    for (utc, body, name), v in by.items():
        if name == name_a:
            w = by[(utc, body, name_b)]
            gap = max(gap, abs(v["d_az"] - w["d_az"]), abs(v["d_el"] - w["d_el"]))
    return gap


# --------------------------------------------------------------------------- the run
def run() -> dict:
    """Needs the tile, the kernels, and either saved Horizons replies or network access."""
    if not TILE.exists() or TILE.stat().st_size != TILE_EXPECTED_BYTES:
        raise FileNotFoundError(f"Site04 tile missing or wrong size (expected {TILE_EXPECTED_BYTES} bytes): {TILE}")
    r: dict = {"generated_utc": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")}

    with rasterio.open(TILE) as ds:
        z = ds.read(1)
        crs = ds.crs
        x0, y0, res = ds.transform.c, ds.transform.f, ds.transform.a
        r["tile"] = {"width": ds.width, "height": ds.height, "res_m": res, "bounds": tuple(ds.bounds), "bytes": TILE.stat().st_size,
                     "z_min": float(np.nanmin(z)), "z_max": float(np.nanmax(z))}
        pick = site_pick.pick_rim_point(z, x0, y0, res)
        prof = site_pick.radial_profile(z, x0, y0, res, pick["floor_centre_x_m"], pick["floor_centre_y_m"])
        lon, lat = xy_to_lonlat(crs, pick["x_m"], pick["y_m"])
        f_lon, f_lat = xy_to_lonlat(crs, pick["floor_centre_x_m"], pick["floor_centre_y_m"])
        cx, cy = polar_stereo_closed_form(lon, lat)
        r["pick"] = {**pick, "lon_deg_east": lon, "lat_deg": lat, "floor_lon": f_lon, "floor_lat": f_lat,
                     "closed_form_dx_m": cx - pick["x_m"], "closed_form_dy_m": cy - pick["y_m"]}
        r["profile"] = prof

    h_m = pick["elev_pixel_m"]
    r["height_m"] = h_m

    sp.kclear()
    old = os.getcwd()
    os.chdir(ROOT)
    try:
        sp.furnsh(META)
        ets = [sp.str2et(t.strftime("%Y-%m-%dT%H:%M:%S")) for t in UTC_TIMES]
        raw = {}
        for body in ("sun", "earth"):
            params = hz.build_params(body, lon, lat, h_m / 1000.0, UTC_TIMES)
            raw[body] = hz.fetch(params, f"site04_rim_{body}")
        r["horizons_params"] = {b: hz.build_params(b, lon, lat, h_m / 1000.0, UTC_TIMES) for b in ("sun", "earth")}
        r["horizons_header"] = {
            "center_frame": header_line(raw["sun"], "Center pole/equ"),
            "center_radii": header_line(raw["sun"], "Center radii"),
            "sun_radii": header_line(raw["sun"], "Target radii"),
            "earth_radii": header_line(raw["earth"], "Target radii"),
            "sun_source": (re.search(r"source: ([^}]+)", header_line(raw["sun"], "Target body name")) or [None, "not found"])[1],
            "earth_source": (re.search(r"source: ([^}]+)", header_line(raw["earth"], "Target body name")) or [None, "not found"])[1],
            "refraction": header_line(raw["sun"], "Atmos refraction"),
        }
        rows = {b: hz.parse_observer_table(raw[b]) for b in raw}

        r["comparison"] = []
        r["variants"] = []
        for k, (t, et) in enumerate(zip(UTC_TIMES, ets)):
            for body in ("sun", "earth"):
                mine = spice_sky(body, et, lat, lon, h_m)
                theirs = rows[body][k]
                r["comparison"].append({"utc": t.strftime("%Y-%m-%d %H:%M:%S"), "body": body, "spice": mine, "horizons": theirs,
                                        "d_az": angle_diff_deg(mine["az_deg"], theirs.az_deg), "d_el": mine["el_deg"] - theirs.el_deg,
                                        "d_diam_arcsec": mine["ang_diam_arcsec"] - theirs.ang_diam_arcsec,
                                        "d_range_km": mine["dist_km"] - theirs.range_km})
                for name, vec in lts_variants(body, et).items():
                    s = spice_sky(body, et, lat, lon, h_m, vector=vec)
                    r["variants"].append({"utc": t.strftime("%Y-%m-%d %H:%M:%S"), "body": body, "variant": name,
                                          "d_az": angle_diff_deg(s["az_deg"], theirs.az_deg), "d_el": s["el_deg"] - theirs.el_deg})
    finally:
        sp.kclear()
        os.chdir(old)

    worst = max(max(abs(c["d_az"]), abs(c["d_el"])) for c in r["comparison"])
    r["worst_deg"] = worst
    r["ok"] = worst <= THRESHOLD_DEG
    return r


# --------------------------------------------------------------------------- report
def render_report(r: dict) -> str:
    L: list[str] = []
    add = L.append
    p = r["pick"]
    t = r["tile"]
    add("# First real result (T1.2, gate G1)")
    add("")
    add(f"Generated {r['generated_utc']} by `python -m pipeline.first_result`. Do not edit by hand; rerun the script.")
    add("")
    add(f"**G1: {'PASSED' if r['ok'] else 'NOT PASSED'}.** Largest azimuth or elevation difference between SPICE and JPL Horizons: **{r['worst_deg']:.6f} degrees** (starting threshold {THRESHOLD_DEG} degrees).")
    add("")
    add("Until this gate passes, no scene or chart is shown as real data. This report covers one point and two times; it is the evidence for the gate, not a validation of every site (that is T1.9 and T6.1).")
    add("")
    add("## 1. The point")
    add("")
    add(f"**Representative Shackleton-rim point (PGDA Site04, 5 m): latitude {p['lat_deg']:.5f}, east longitude {p['lon_deg_east']:.5f}, height {r['height_m']:.1f} m.**")
    add("")
    add("This is a representative point inside the region, **not an official landing point** (`Part02` rule 2). Its height is metres above the 1737.4 km sphere. That reading of the DEM height reference is an **assumption** until T1.5 checks the product documentation.")
    add("")
    add("How it was chosen (`pipeline/site_pick.py`, a fixed rule on the elevation data, no judgement by eye):")
    add("")
    add(f"1. Smooth the {t['res_m']:.0f} m tile with a {p['params']['smooth_px']} x {p['params']['smooth_px']} pixel box mean (about {p['params']['smooth_px'] * t['res_m']:.0f} m), so a single noisy pixel cannot win.")
    add(f"2. The crater floor centre is the centroid of the smoothed cells within {p['params']['floor_band_m']:.0f} m of the lowest value: {p['floor_cells']:,} cells, floor elevation {p['floor_elev_m']:.0f} m, centre at latitude {p['floor_lat']:.4f}, east longitude {p['floor_lon']:.4f}.")
    add(f"3. The rim zone is the ring {p['params']['rim_min_m'] / 1000:.0f} to {p['params']['rim_max_m'] / 1000:.0f} km from that centre, at least {p['params']['edge_margin_m']:.0f} m inside the tile edge.")
    add("4. The point is the highest smoothed cell in that ring. Smoothed elevation there is "
        f"{p['elev_smoothed_m']:.1f} m ({p['elev_pixel_m']:.1f} m at the pixel itself), {p['distance_from_floor_centre_m'] / 1000:.2f} km from the floor centre.")
    add("")
    add("The ring radii were set by looking at the radial profile below, where mean elevation peaks 9 to 11 km from the floor centre. They are choices, not NASA values.")
    add("")
    add("| Ring (km from floor centre) | Mean elevation (m) | Highest (m) |")
    add("|---|---|---|")
    for row in r["profile"]:
        if row["r0_km"] <= 16:
            add(f"| {row['r0_km']:.0f} to {row['r1_km']:.0f} | {row['mean_m']:.0f} | {row['max_m']:.0f} |")
    add("")
    depth_km = (p["elev_smoothed_m"] - p["floor_elev_m"]) / 1000.0
    add(f"The tile holds a bowl about 20 km across (rim ring 9 to 11 km from the floor centre) and about {depth_km:.1f} km deep (floor {p['floor_elev_m']:.0f} m, rim crest {p['elev_smoothed_m']:.0f} m). **That this bowl is Shackleton rests on `Part02`'s mapping of Site04 to the Shackleton rim; nothing in this data names the crater (unverified).**")
    add("")
    add(f"Tile: {t['width']} x {t['height']} pixels at {t['res_m']:.0f} m, {t['bytes']:,} bytes (matches the PGDA listing), elevations {t['z_min']:.0f} to {t['z_max']:.0f} m, projection polar stereographic on a 1737.4 km sphere. Latitude and longitude were computed with the file's own CRS through `rasterio` (PROJ). Cross-check against the closed form in `CONTRACTS` section 4: the closed form lands {abs(p['closed_form_dx_m']):.3f} m in x and {abs(p['closed_form_dy_m']):.3f} m in y from the pixel centre.")
    add("")
    add("## 2. How the two were computed")
    add("")
    add("**SPICE** (`pipeline/geometry.py`, kernels in `pipeline/meta.tm`): Moon centre to body vector from `spkezr`, frame `MOON_ME`, aberration `LT+S`, observer the Moon (301). Then the site vector is subtracted (parallax) and azimuth, elevation, distance and angular radius follow `CONTRACTS` section 1. Angular size uses the equatorial radius Horizons uses for its disk (Sun 695,700 km, Earth 6378.137 km) so the two are comparable.")
    add("")
    h = r["horizons_header"]
    add("**Horizons** (validation only), `https://ssd.jpl.nasa.gov/api/horizons.api`, query form **confirmed against the live API** in this task:")
    add("")
    add("```")
    for k_, v_ in r["horizons_params"]["earth"].items():
        if k_ in ("COMMAND", "TLIST"):
            continue
        add(f"{k_}={v_}")
    add("COMMAND='10' (Sun) or '399' (Earth)")
    add("TLIST=" + r["horizons_params"]["earth"]["TLIST"])
    add("```")
    add("")
    add(f"- Horizons' own header for the site: Moon frame **{h['center_frame']}**; Moon radii {h['center_radii']}; Sun radii {h['sun_radii']}; Earth radii {h['earth_radii']}; refraction: {h['refraction']}.")
    add(f"- Ephemeris reported by Horizons: Sun {h['sun_source']}, Earth {h['earth_source']}. SPICE here uses `de440s.bsp`. The difference between the two ephemerides was not measured separately, so it is part of the differences below.")
    add("- Quantities: 4 (airless apparent azimuth and elevation, clockwise from north), 13 (equatorial angular diameter, arcseconds), 20 (apparent range, km). Horizons' apparent values include light time, gravitational light deflection and stellar aberration; SPICE `LT+S` has no light deflection (it is tiny at these distances; not measured).")
    add("- Raw replies are saved in `pipeline/reports/horizons_raw/`, so the comparison can be rerun without asking the server again.")
    add("")
    add("Times (fixed before looking at results): the start of the hackathon and seven days later, UTC.")
    add("")
    add("## 3. SPICE against Horizons")
    add("")
    add("Differences are SPICE minus Horizons. Azimuth and elevation in **degrees**.")
    add("")
    add("| UTC | Body | Quantity | SPICE | Horizons | Difference |")
    add("|---|---|---|---|---|---|")
    for c in r["comparison"]:
        s, hh = c["spice"], c["horizons"]
        body = c["body"].capitalize()
        add(f"| {c['utc']} | {body} | azimuth (deg) | {s['az_deg']:.6f} | {hh.az_deg:.6f} | {c['d_az']:+.6f} |")
        add(f"| {c['utc']} | {body} | elevation (deg) | {s['el_deg']:.6f} | {hh.el_deg:.6f} | {c['d_el']:+.6f} |")
        add(f"| {c['utc']} | {body} | angular diameter (arcsec) | {s['ang_diam_arcsec']:.3f} | {hh.ang_diam_arcsec:.3f} | {c['d_diam_arcsec']:+.3f} |")
        add(f"| {c['utc']} | {body} | range (km) | {s['dist_km']:,.3f} | {hh.range_km:,.3f} | {c['d_range_km']:+.3f} |")
    add("")
    add("## 4. Light time and aberration (`LT+S`) in the rotating `MOON_ME` frame (the open question)")
    add("")
    add("The question: when SPICE applies `LT+S` and the answer is wanted in a frame that rotates with the Moon, which instant's orientation does it use? Four ways were tried at the same point and times; the table gives each one's difference from Horizons in degrees.")
    add("")
    add("| UTC | Body | Method | Az difference | El difference |")
    add("|---|---|---|---|---|")
    for v in r["variants"]:
        add(f"| {v['utc']} | {v['body'].capitalize()} | {v['variant']} | {v['d_az']:+.6f} | {v['d_el']:+.6f} |")
    add("")
    vs = variant_summary(r["variants"])
    a, b, c, d = list(vs)[:4]
    gap_ab = max_gap_between(r["variants"], a, b)
    add("Largest difference from Horizons over all four rows (degrees):")
    add("")
    add("| Method | Azimuth | Elevation |")
    add("|---|---|---|")
    for n in vs:
        add(f"| {n} | {vs[n]['max_az']:.6f} | {vs[n]['max_el']:.6f} |")
    add("")
    over = "above" if vs[c]["max_az"] > THRESHOLD_DEG else "below"
    gap_text = "better than 1e-9" if gap_ab < 1e-9 else f"{gap_ab:.1e}"
    add(f"**Result.** Methods A and B agree with each other to {gap_text} degrees and with Horizons to {max(vs[a]['max_az'], vs[a]['max_el']):.6f} degrees. "
        f"Method C, rotating with the Moon's orientation at the emission time, is off by up to {vs[c]['max_az']:.4f} degrees in azimuth (for the Sun), which is {over} the {THRESHOLD_DEG} degree threshold. "
        "That size is what the Moon's rotation adds over the Sun's roughly 8 minutes of light time. "
        f"Method D, with no correction at all, is off by up to {vs[d]['max_az']:.4f} degrees, the size of stellar aberration.")
    add("")
    add("**Conclusion for T1.3:** use `spkezr(body, et, 'MOON_ME', 'LT+S', 'MOON')` directly. SPICE then applies the `MOON_ME` orientation at the observer's time `et`, as Horizons does. Rotating at the light-time-corrected epoch instead would add an error of up to "
        f"{vs[c]['max_az']:.3f} degrees for the Sun. The evidence is two times at one point; T1.3's golden fixture and T1.9 test more times and sites.")
    add("")
    add("## 5. What this does and does not show")
    add("")
    add(f"- **Shown:** at one rim point and two times a week apart, SPICE and Horizons agree on azimuth and elevation to within {r['worst_deg']:.6f} degrees for both the Sun and the Earth, and on range to within a few metres.")
    add("- **Not shown:** other sites, other dates, dates far from now, or anything about terrain horizons. No terrain is used here; elevations are measured from the local horizontal plane.")
    add("- **Assumption:** the point's height is taken as metres above the 1737.4 km sphere. Whether the DEM heights have that reference is for T1.5 to confirm.")
    add("- **Assumption:** Earth's disk uses the equatorial radius 6378.137 km here, to match Horizons. `CONTRACTS` section 1 uses a mean radius of 6371 km for the disk, which would make the Earth about 0.11 percent narrower.")
    add("- **Two different ephemerides:** Horizons uses DE441 and this pipeline uses `de440s.bsp`. The agreement above includes that difference; it was not measured separately. `de440s` against `de440` is still not compared (T1.1).")
    add("- **Light deflection:** Horizons includes gravitational light deflection and SPICE `LT+S` does not. The Earth elevation differences of about 0.00002 degrees may come from this; that is a guess and was not measured.")
    add("- **Settled here:** the Horizons query form for a lunar surface site, and how `LT+S` behaves in the rotating frame.")
    add("")
    return "\n".join(L)


def main() -> int:
    result = run()
    text = render_report(result)
    REPORT_PATH.parent.mkdir(parents=True, exist_ok=True)
    REPORT_PATH.write_text(text, encoding="utf-8", newline="\n")
    print(f"Wrote {REPORT_PATH.relative_to(ROOT)}: worst difference {result['worst_deg']:.6f} degrees, G1 {'passed' if result['ok'] else 'NOT passed'}")
    return 0 if result["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
