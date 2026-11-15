# Texture credits

All four images are NASA products in the public domain. They were resized and re-encoded
for the web by `tools/build_textures.py`; the originals are not in this repository.

| File | Source | Credit |
|---|---|---|
| `moon_color_4k.jpg` | CGI Moon Kit, colour map `lroc_color_poles_4k.tif`, https://svs.gsfc.nasa.gov/4720/ | NASA's Scientific Visualization Studio; Lunar Reconnaissance Orbiter Camera (LROC) |
| `moon_slope_4k.jpg` | Derived from the CGI Moon Kit elevation map `ldem_16_uint.tif`, https://svs.gsfc.nasa.gov/4720/ | NASA's Scientific Visualization Studio; Lunar Orbiter Laser Altimeter (LOLA). Slopes are a derived result. |
| `earth_day_4k.jpg` | Blue Marble Next Generation with topography and bathymetry, December 2004, `world.topo.bathy.200412.3x5400x2700.jpg` | NASA Earth Observatory (Reto Stöckli) |
| `earth_night_2k.jpg` | Black Marble 2016, `BlackMarble_2016_01deg.jpg` | NASA Earth Observatory (Joshua Stevens), Suomi NPP VIIRS data from Miguel Román, NASA GSFC |

`moon_slope_4k.jpg` stores the east slope in red and the north slope in green, as rise over
run with square-root encoding: `s = 2v - 1; slope = sign(s) * s * s`.

Retrieved 2026-11-14. The Earth images were downloaded from `assets.science.nasa.gov`
(`/content/dam/science/esd/eo/images/bmng/bmng-topography-bathymetry/december/` and
`/content/dam/science/esd/eo/images/imagerecords/144000/144898/`). Earth Observatory credits
(Reto Stöckli for Blue Marble Next Generation December 2004; Joshua Stevens and Miguel Román
for Black Marble 2016) were verified and cited in `docs/citations.md` (T7.2).
