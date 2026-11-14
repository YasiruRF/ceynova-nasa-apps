# First real result (T1.2, gate G1)

Generated 2026-11-14T06:45:39Z by `python -m pipeline.first_result`. Do not edit by hand; rerun the script.

**G1: PASSED.** Largest azimuth or elevation difference between SPICE and JPL Horizons: **0.000021 degrees** (starting threshold 0.05 degrees).

Until this gate passes, no scene or chart is shown as real data. This report covers one point and two times; it is the evidence for the gate, not a validation of every site (that is T1.9 and T6.1).

## 1. The point

**Representative Shackleton-rim point (PGDA Site04, 5 m): latitude -89.77978, east longitude -156.36202, height 1737.7 m.**

This is a representative point inside the region, **not an official landing point** (`Part02` rule 2). Its height is metres above the 1737.4 km sphere. That reading of the DEM height reference is an **assumption** until T1.5 checks the product documentation.

How it was chosen (`pipeline/site_pick.py`, a fixed rule on the elevation data, no judgement by eye):

1. Smooth the 5 m tile with a 21 x 21 pixel box mean (about 105 m), so a single noisy pixel cannot win.
2. The crater floor centre is the centroid of the smoothed cells within 100 m of the lowest value: 76,380 cells, floor elevation -2845 m, centre at latitude -89.7244, east longitude 127.8016.
3. The rim zone is the ring 8 to 12 km from that centre, at least 500 m inside the tile edge.
4. The point is the highest smoothed cell in that ring. Smoothed elevation there is 1735.8 m (1737.7 m at the pixel itself), 9.33 km from the floor centre.

The ring radii were set by looking at the radial profile below, where mean elevation peaks 9 to 11 km from the floor centre. They are choices, not NASA values.

| Ring (km from floor centre) | Mean elevation (m) | Highest (m) |
|---|---|---|
| 0 to 1 | -2758 | -2695 |
| 1 to 2 | -2615 | -2344 |
| 2 to 3 | -2294 | -1775 |
| 3 to 4 | -1869 | -1171 |
| 4 to 5 | -1344 | -544 |
| 5 to 6 | -770 | 96 |
| 6 to 7 | -235 | 734 |
| 7 to 8 | 300 | 1271 |
| 8 to 9 | 797 | 1661 |
| 9 to 10 | 1119 | 1737 |
| 10 to 11 | 1276 | 1730 |
| 11 to 12 | 1079 | 1623 |
| 12 to 13 | 911 | 1429 |
| 13 to 14 | 859 | 1507 |
| 14 to 15 | 883 | 1660 |
| 15 to 16 | 951 | 1697 |
| 16 to 17 | 1275 | 1803 |

The tile holds a bowl about 20 km across (rim ring 9 to 11 km from the floor centre) and about 4.6 km deep (floor -2845 m, rim crest 1736 m). **That this bowl is Shackleton rests on `Part02`'s mapping of Site04 to the Shackleton rim; nothing in this data names the crater (unverified).**

Tile: 3200 x 3200 pixels at 5 m, 40,980,806 bytes (matches the PGDA listing), elevations -2848 to 1805 m, projection polar stereographic on a 1737.4 km sphere. Latitude and longitude were computed with the file's own CRS through `rasterio` (PROJ). Cross-check against the closed form in `CONTRACTS` section 4: the closed form lands 0.000 m in x and 0.000 m in y from the pixel centre.

## 2. How the two were computed

**SPICE** (`pipeline/geometry.py`, kernels in `pipeline/meta.tm`): Moon centre to body vector from `spkezr`, frame `MOON_ME`, aberration `LT+S`, observer the Moon (301). Then the site vector is subtracted (parallax) and azimuth, elevation, distance and angular radius follow `CONTRACTS` section 1. Angular size uses the equatorial radius Horizons uses for its disk (Sun 695,700 km, Earth 6378.137 km) so the two are comparable.

**Horizons** (validation only), `https://ssd.jpl.nasa.gov/api/horizons.api`, query form **confirmed against the live API** in this task:

```
format=text
OBJ_DATA='NO'
MAKE_EPHEM='YES'
EPHEM_TYPE='OBSERVER'
CENTER='coord@301'
COORD_TYPE='GEODETIC'
SITE_COORD='-156.36202465,-89.77978104,1.737652'
QUANTITIES='4,13,20'
ANG_FORMAT='DEG'
RANGE_UNITS='KM'
CSV_FORMAT='NO'
COMMAND='10' (Sun) or '399' (Earth)
TLIST='2461359.000000000 2461366.000000000'
```

- Horizons' own header for the site: Moon frame **MEAN_ME (high precision) {East-longitude positive}**; Moon radii 1737.4, 1737.4, 1737.4 km {Equator_a, b, pole_c}; Sun radii 695700.0, 695700.0, 695700.0 km {Equator_a, b, pole_c}; Earth radii 6378.137, 6378.137, 6356.752 km {Equator_a, b, pole_c}; refraction: NO (AIRLESS).
- Ephemeris reported by Horizons: Sun DE441, Earth DE441. SPICE here uses `de440s.bsp`. The difference between the two ephemerides was not measured separately, so it is part of the differences below.
- Quantities: 4 (airless apparent azimuth and elevation, clockwise from north), 13 (equatorial angular diameter, arcseconds), 20 (apparent range, km). Horizons' apparent values include light time, gravitational light deflection and stellar aberration; SPICE `LT+S` has no light deflection (it is tiny at these distances; not measured).
- Raw replies are saved in `pipeline/reports/horizons_raw/`, so the comparison can be rerun without asking the server again.

Times (fixed before looking at results): the start of the hackathon and seven days later, UTC.

## 3. SPICE against Horizons

Differences are SPICE minus Horizons. Azimuth and elevation in **degrees**.

| UTC | Body | Quantity | SPICE | Horizons | Difference |
|---|---|---|---|---|---|
| 2026-11-14 12:00:00 | Sun | azimuth (deg) | 276.879718 | 276.879718 | -0.000000 |
| 2026-11-14 12:00:00 | Sun | elevation (deg) | 1.582999 | 1.582999 | -0.000000 |
| 2026-11-14 12:00:00 | Sun | angular diameter (arcsec) | 1941.825 | 1941.825 | -0.000 |
| 2026-11-14 12:00:00 | Sun | range (km) | 147,798,044.617 | 147,798,044.620 | -0.003 |
| 2026-11-14 12:00:00 | Earth | azimuth (deg) | 154.432421 | 154.432422 | -0.000001 |
| 2026-11-14 12:00:00 | Earth | elevation (deg) | -4.320274 | -4.320253 | -0.000021 |
| 2026-11-14 12:00:00 | Earth | angular diameter (arcsec) | 6490.532 | 6490.531 | +0.001 |
| 2026-11-14 12:00:00 | Earth | range (km) | 405,402.680 | 405,402.681 | -0.001 |
| 2026-11-21 12:00:00 | Sun | azimuth (deg) | 191.740091 | 191.740091 | +0.000000 |
| 2026-11-21 12:00:00 | Sun | elevation (deg) | 1.323069 | 1.323069 | +0.000000 |
| 2026-11-21 12:00:00 | Sun | angular diameter (arcsec) | 1938.328 | 1938.328 | -0.000 |
| 2026-11-21 12:00:00 | Sun | range (km) | 148,064,697.319 | 148,064,697.320 | -0.001 |
| 2026-11-21 12:00:00 | Earth | azimuth (deg) | 149.587144 | 149.587145 | -0.000001 |
| 2026-11-21 12:00:00 | Earth | elevation (deg) | 4.696105 | 4.696123 | -0.000018 |
| 2026-11-21 12:00:00 | Earth | angular diameter (arcsec) | 7025.881 | 7025.880 | +0.001 |
| 2026-11-21 12:00:00 | Earth | range (km) | 374,514.986 | 374,514.987 | -0.001 |

## 4. Light time and aberration (`LT+S`) in the rotating `MOON_ME` frame (the open question)

The question: when SPICE applies `LT+S` and the answer is wanted in a frame that rotates with the Moon, which instant's orientation does it use? Four ways were tried at the same point and times; the table gives each one's difference from Horizons in degrees.

| UTC | Body | Method | Az difference | El difference |
|---|---|---|---|---|
| 2026-11-14 12:00:00 | Sun | A spkezr in MOON_ME, LT+S | -0.000000 | -0.000000 |
| 2026-11-14 12:00:00 | Sun | B J2000 LT+S, rotated at observer time et | -0.000000 | -0.000000 |
| 2026-11-14 12:00:00 | Sun | C J2000 LT+S, rotated at et - light time | +0.075192 | +0.000312 |
| 2026-11-14 12:00:00 | Sun | D spkezr in MOON_ME, geometric (NONE) | +0.005657 | +0.000046 |
| 2026-11-14 12:00:00 | Earth | A spkezr in MOON_ME, LT+S | -0.000001 | -0.000021 |
| 2026-11-14 12:00:00 | Earth | B J2000 LT+S, rotated at observer time et | -0.000001 | -0.000021 |
| 2026-11-14 12:00:00 | Earth | C J2000 LT+S, rotated at et - light time | +0.000206 | -0.000021 |
| 2026-11-14 12:00:00 | Earth | D spkezr in MOON_ME, geometric (NONE) | +0.000184 | +0.000016 |
| 2026-11-21 12:00:00 | Sun | A spkezr in MOON_ME, LT+S | +0.000000 | +0.000000 |
| 2026-11-21 12:00:00 | Sun | B J2000 LT+S, rotated at observer time et | +0.000000 | +0.000000 |
| 2026-11-21 12:00:00 | Sun | C J2000 LT+S, rotated at et - light time | +0.075312 | +0.000086 |
| 2026-11-21 12:00:00 | Sun | D spkezr in MOON_ME, geometric (NONE) | +0.005919 | +0.000006 |
| 2026-11-21 12:00:00 | Earth | A spkezr in MOON_ME, LT+S | -0.000001 | -0.000018 |
| 2026-11-21 12:00:00 | Earth | B J2000 LT+S, rotated at observer time et | -0.000001 | -0.000018 |
| 2026-11-21 12:00:00 | Earth | C J2000 LT+S, rotated at et - light time | +0.000190 | -0.000018 |
| 2026-11-21 12:00:00 | Earth | D spkezr in MOON_ME, geometric (NONE) | +0.000200 | +0.000014 |

Largest difference from Horizons over all four rows (degrees):

| Method | Azimuth | Elevation |
|---|---|---|
| A spkezr in MOON_ME, LT+S | 0.000001 | 0.000021 |
| B J2000 LT+S, rotated at observer time et | 0.000001 | 0.000021 |
| C J2000 LT+S, rotated at et - light time | 0.075312 | 0.000312 |
| D spkezr in MOON_ME, geometric (NONE) | 0.005919 | 0.000046 |

**Result.** Methods A and B agree with each other to better than 1e-9 degrees and with Horizons to 0.000021 degrees. Method C, rotating with the Moon's orientation at the emission time, is off by up to 0.0753 degrees in azimuth (for the Sun), which is above the 0.05 degree threshold. That size is what the Moon's rotation adds over the Sun's roughly 8 minutes of light time. Method D, with no correction at all, is off by up to 0.0059 degrees, the size of stellar aberration.

**Conclusion for T1.3:** use `spkezr(body, et, 'MOON_ME', 'LT+S', 'MOON')` directly. SPICE then applies the `MOON_ME` orientation at the observer's time `et`, as Horizons does. Rotating at the light-time-corrected epoch instead would add an error of up to 0.075 degrees for the Sun. The evidence is two times at one point; T1.3's golden fixture and T1.9 test more times and sites.

## 5. What this does and does not show

- **Shown:** at one rim point and two times a week apart, SPICE and Horizons agree on azimuth and elevation to within 0.000021 degrees for both the Sun and the Earth, and on range to within a few metres.
- **Not shown:** other sites, other dates, dates far from now, or anything about terrain horizons. No terrain is used here; elevations are measured from the local horizontal plane.
- **Assumption:** the point's height is taken as metres above the 1737.4 km sphere. Whether the DEM heights have that reference is for T1.5 to confirm.
- **Assumption:** Earth's disk uses the equatorial radius 6378.137 km here, to match Horizons. `CONTRACTS` section 1 uses a mean radius of 6371 km for the disk, which would make the Earth about 0.11 percent narrower.
- **Two different ephemerides:** Horizons uses DE441 and this pipeline uses `de440s.bsp`. The agreement above includes that difference; it was not measured separately. `de440s` against `de440` is still not compared (T1.1).
- **Light deflection:** Horizons includes gravitational light deflection and SPICE `LT+S` does not. The Earth elevation differences of about 0.00002 degrees may come from this; that is a guess and was not measured.
- **Settled here:** the Horizons query form for a lunar surface site, and how `LT+S` behaves in the rotating frame.
