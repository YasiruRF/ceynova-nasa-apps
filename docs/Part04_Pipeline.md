# Part 4 — Compute pipeline and data sources

Status: decided by the team lead. Items marked **Unverified** have not been confirmed and must be checked before use. Downloads are deferred until the planning parts are finished; see `Prerequisites.md` for the commands.

## Architecture in one paragraph

The Sun's and Earth's positions relative to the Moon's centre, in the `MOON_ME` frame, do not depend on the site. One global ephemeris is computed offline with SPICE. The browser turns it into a local elevation and azimuth for any latitude and longitude by vector subtraction and a dot product. Curated sites and custom coordinates therefore share one code path and need no server for geometry. A backend is needed only to compute a terrain horizon profile for a custom point.

## Kernels (verified by directory listing and HEAD requests on 2026-11-13)

| File | Purpose | Bytes |
|---|---|---|
| `de440s.bsp` | Sun, Earth, Moon positions | 32,726,016 |
| `moon_pa_de440_200625.bpc` | lunar orientation | 12,863,488 |
| `moon_de440_250416.tf` | defines `MOON_PA` and `MOON_ME` | 19,478 |
| `moon_assoc_me.tf` | sets `MOON_ME` as the Moon body-fixed frame | 8,468 |
| `naif0012.tls` | leap seconds | 5,257 |
| `pck00011.tpc` | body radii | 131,226 |

- With the DE440 set, `MOON_ME` is `MOON_ME_DE440_ME421`, which NAIF describes as closely aligned with the DE421 mean-Earth frame the LOLA DEMs use. The rotation angles differ by about 0.1–0.2 arcsec, which is about a metre or two on the lunar surface and negligible against a 20 m DEM.
- **Unverified:** that `de440s.bsp` can replace the full `de440.bsp` (114 MB). Compare the two once.
- **Verified (T1.1, `pipeline/reports/kernel_check.md`):** `de440s.bsp` covers 1849-12-25T23:59:19 to 2150-01-21T23:58:51 UTC for the Sun, Earth and Moon; `moon_pa_de440_200625.bpc` covers 1549-12-30 to 2650-01-24 UTC. The usable range is the intersection, which is the `de440s.bsp` range. `MOON_ME` resolves to frame id 31001 and is the Moon's body-fixed frame.
- **Noted (T1.1):** `pck00011.tpc` gives the Sun's radius as 695,700 km; `CONTRACTS.md` section 1 says 696,000 km. The difference is about 0.0001° of angular radius. Decided by the section 1 owner (P3): use the kernel value, 695,700 km; the contract text is changed in a separate `contract:` pull request.

## Global ephemeris

- **Contents per sample:** Sun unit vector and distance; Earth position vector in km. Both are Moon-centre vectors in `MOON_ME`, with light-time and stellar aberration corrections.
- **Cadence:** 30 minutes, with cubic interpolation in the browser. Test interpolation against direct SPICE; if the error exceeds about 0.01°, use 10-minute cadence. Test whether 60-minute cadence also passes for later years (it would halve the size).
- **Files:** one per year (491 KB each at 30 minutes, 492 KB in a leap year; measured in T1.3), loaded on demand and cached. A window of one year touches at most two files.
- **Time range:** see `Part05_Time_and_Coordinates.md`.
- **Time convention:** timestamps stored in UTC and converted to SPICE ephemeris time offline.
- **Surface model:** the Moon is a sphere of radius 1737.4 km, and "up" is radial. This matches the LOLA DEM and the PGDA illumination products and avoids ellipsoid ambiguity.
- **Parallax:** Earth's direction from a surface point differs from the Moon-centre direction by up to about 0.26°. The vector subtraction handles this exactly.
- **Precision:** store Earth vectors as float32 (error far below the margin). Store the Sun as a unit vector plus distance.

## Horizon pipeline

See `Part03_Fidelity_and_Horizon.md` for the method. Curated terrain-aware sites are computed offline from the 20 m DEM and shipped as small files. Maximum ray range is 150 km, with sensitivity to that limit tested. A 100 km window at 20 m is about 100 million pixels, so far rays should sample coarser overviews of the cloud-optimised GeoTIFF rather than the full-resolution grid. **Measured in T1.5** (`pipeline/reports/horizon_check.md`) on the local 20 m file: the engine reads full-resolution windows out to 20 km, then the file's own 2x, 4x and 8x overviews (a cell is never larger than the sampling step). A complete 150 km, 720-azimuth horizon takes about 1.1 s and reads about 15.6 million cells, 1.7 percent of the file. Out to 40 km, using overviews instead of full resolution changed the horizon by at most 0.007° (mean 0.0002°) at the Shackleton rim point (one point; the range sensitivity is T6.1). Reading the file over NASA's server was not tested (**unverified**; HEAD requests confirm range requests are supported).

## Backend (custom terrain-aware points)

- A small FastAPI service with one endpoint that returns a horizon profile for a latitude, longitude and observer height.
- It uses the **80 m DEM** (189,158,392 bytes), not the 20 m one. Results are labelled "terrain-aware (80 m)". Curated sites use 20 m and are labelled as such.
- It reads the DEM in windows, not as a whole grid, because a 150 km radius at 80 m is about 7,500 by 7,500 pixels.
- **Hosting:** Render. The free tier spins down after 15 minutes idle and takes about 30–60 seconds to wake. **Unverified:** free-tier RAM and disk limits; check Render's docs before deploying. If RAM is too small, a Hugging Face Space is an alternative (**unverified** for 2026).
- **Demo-day rules:** hit the endpoint a few minutes before presenting and keep a ping running during the event.
- **Fallback:** if the backend does not answer, the UI says "terrain data unavailable, showing geometric" and keeps working. The curated sites never depend on the backend.

## Validation

- Compare SPICE output with JPL Horizons at two timestamps per site. The Horizons query for a lunar surface site is **confirmed (T1.2, `pipeline/reports/first_result.md`)**: `CENTER='coord@301'`, `COORD_TYPE='GEODETIC'`, `SITE_COORD='<east lon>,<lat>,<alt km>'`, `QUANTITIES='4,13,20'` (azimuth and elevation, angular diameter, range). Horizons reports its Moon frame as `MEAN_ME`, a 1737.4 km sphere, and a Sun radius of 695,700 km. **Settled (T1.2):** `spkezr(body, et, 'MOON_ME', 'LT+S', 'MOON')` applies the `MOON_ME` orientation at the observer's time and agrees with Horizons to 0.000021 degrees at one Site04 rim point at two times; rotating at the light-time-corrected epoch is wrong by up to 0.075 degrees for the Sun.
- Run an 18.6-year hourly calculation and compare with PGDA product 69 (average Sun and Earth visibility at 60 m for 85°S–90°S). Differences are explained, not forced to match.
- Apollo sites: check Sun elevation at landing against mission records (**unverified** that these are easy to obtain).
- **Date-specific visual cross-checks** (not averages, in line with `Mistakes.md`): NASA SVS 5038 "The Sun's Path at Different Lunar Latitudes" (https://svs.gsfc.nasa.gov/5038/) for the shape of the Sun's path at the south pole; SVS 5027 (sunlight and shadow within 80°S, 2025–2028) and SVS 4930 (illumination at the South Pole, 2023–2030) for dated illumination. These are videos, not data, so they are spot checks only. Their contents were not fetched (**unverified**).
- **Site cross-check in Quickmap** (https://quickmap.lroc.asu.edu/): confirm each curated site's position and surrounding terrain visually.

## Challenge-listed resources (from the challenge Resources tab, recorded in `Data_Source.md`)

| Resource | How CeyNova uses it |
|---|---|
| JPL Horizons | Independent validation of SPICE output (two timestamps per site), with the comparison shown in the method panel so its use is visible. |
| Quickmap (LROC, Arizona State University) | Visual cross-check of site positions and terrain. |
| Moon Trek | Visual cross-check. Whether it offers a usable tile or download service was not documented in the page content retrieved (**unverified**). |

The main computation uses NAIF SPICE kernels (NASA/JPL) and the LOLA DEMs from NASA's PGDA. Horizons is a listed resource and is genuinely used, which satisfies the "at least one challenge resource" rule, but its role is validation, not computation. Say this plainly in the submission.

## Moon texture (open)

The Moon-scale sphere needs a global image. SVS 5038 lists the LROC WAC Color Mosaic (natural colour, Hapke normalised) and SLDEM2015 (http://imbrium.mit.edu/EXTRAS/SLDEM2015/) among its source datasets. Neither was inspected for size or licence. Choose and verify one before the Moon scale is built, and credit it.

## Files the app loads

- `ephemeris/<year>.bin` — global ephemeris, one per year.
- `sites.json` — id, name, latitude, longitude, tier, source, frame.
- `horizon/<site>.json` — horizon profile per terrain-aware site, with provenance.

Every data file carries provenance: kernel names, DEM product and resolution, parameters, and retrieval date.

## Environment

Python 3.12.3 and numpy are installed. `spiceypy`, `rasterio`, `numba`, `fastapi` and `uvicorn` are not installed; installation commands are in `Prerequisites.md`. The machine has 16 cores and 31 GB RAM.

## Open items

- Confirm `de440s.bsp` substitution and the real kernel coverage.
- Confirm the Horizons query syntax.
- Confirm Render free-tier limits.
- Decide when to download (deferred).
