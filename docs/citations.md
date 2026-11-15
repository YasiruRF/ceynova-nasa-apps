# NASA & External Data Citations (`T7.2`)

All planetary coordinates, reference frames, terrain models, and surface imagery used by CeyNova are listed below with their exact scope in the project (**runtime data**, **visual texture only**, or **independent validation only**).

**Trademark & Seal Policy:** CeyNova does **not** use or include any AI-generated or recreated NASA seals, logos, or mission insignia in the application, presentation deck, or documentation.

---

## 1. Ephemerides & Reference Frames (Runtime)

- **NASA NAIF SPICE Toolkit & Planetary Kernels:**
  - Kernels: `de440s.bsp`, `moon_pa_de440_200625.bpc`, `moon_de440_250416.tf`, `naif0012.tls`, `pck00011.tpc`.
  - Role: Runtime generation of yearly `MOON_ME` ephemeris files (`data/ephemeris/<year>.bin`, `LT+S` aberration from Moon centre at observer epoch) using `MOON_RADIUS_KM = 1737.4` and `SUN_RADIUS_KM = 695,700`. (`EARTH_DISK_RADIUS_KM = 6371` is an explicit documented mean-radius assumption.)
  - Source: NASA Navigation and Ancillary Information Facility (NAIF), Jet Propulsion Laboratory — <https://naif.jpl.nasa.gov/naif/data.html>

---

## 2. Lunar Topography & Site Coordinates (Runtime & Catalogue)

- **NASA LRO Lunar Orbiter Laser Altimeter (LOLA) South Polar Gridded Data Records (`LDEM_80S_20M` / `LDEM_80S_80M`):**
  - Role: Terrain ray-march horizon generation (`pipeline/horizon/horizon.py`, up to `150 km` range) for bundled `20 m` south-polar sites (`data/horizon/*_medium.json`).
  - Source: NASA Planetary Data System (PDS) Geosciences Node, LRO LOLA — <https://imbrium.mit.edu/DATA/LOLA_GDR/POLAR/FLOAT_IMG/> / <https://pds-geosciences.wustl.edu/missions/lro/lola.htm>

- **NASA PGDA Product 78 — High-Resolution LOLA Topography for Lunar South Pole Sites:**
  - Dataset: `Site04_final_adj_5mpp_surf.tif` (Michael K. Barker et al., NASA Goddard Space Flight Center).
  - Role: Representative rim/peak point picking rule for `shackleton_rim` and `peak_near_shackleton` (`data/sites.json`, `pipeline/site_pick.py`).
  - Source: NASA Planetary Geodesy Data Archive (PGDA), Product 78 — <https://pgda.gsfc.nasa.gov/products/78>

- **LOLA + Kaguya Merged Equatorial Elevation Model (`SLDEM2015`, 60 m/pixel, 60°S–60°N):**
  - Role: Considered for non-polar terrain horizons (`T5.11`), which were **deferred** and are not part of this release. No SLDEM2015 data is used by the app; non-polar sites display `Geometric` in `data/sites.json`.
  - Source: NASA PDS LOLA / JAXA Kaguya — <https://imbrium.mit.edu/EXTRAS/SLDEM2015/>

- **Landing Site Touchdown & Target Coordinates (`data/sites.json`):**
  - **NSSDC / LRO Apollo coordinates:** Wagner et al. (*Icarus* 283, 2017) via NASA Space Science Data Coordinated Archive — <https://nssdc.gsfc.nasa.gov/planetary/lunar/lunar_sites.html> (`apollo11`, `apollo15`, `apollo17`).
  - **LROC / ASU Spacecraft Coordinates:** `change4` (<https://www.lroc.asu.gov/posts/1087>) and `blue_ghost_1` (<https://www.lroc.im-ldi.com/images/1400>, <https://lroc.im-ldi.com/image_tags/Robotic%20Spacecraft>).
  - **NASA IM-1 Odysseus Landing Coordinates:** NASA LRO release — <https://www.nasa.gov/missions/lro/nasas-lro-images-intuitive-machines-odysseus-lander/>.

- **IAU / USGS Gazetteer of Planetary Nomenclature:**
  - Role: Curated 14-feature lunar cartographic label dataset (`web/src/data/lunarFeatures.json`, kept strictly separate from landing-site records).
  - Source: USGS Astrogeology Science Center / International Astronomical Union — <https://planetarynames.wr.usgs.gov/>

---

## 3. Independent Validation Datasets (Validation Use Only — Never Runtime)

- **NASA JPL Horizons System:**
  - Role: **Validation only** (`pipeline/validation/horizons_compare.py`, `docs/VALIDATION.md` §1). Used across `80` pairwise ephemeris comparisons (`5` sites × `2` UTC epochs × `2` bodies × `4` quantities), confirming runtime SPICE agreement within `0.000021°`. Not called by the browser app at runtime.
  - Source: NASA/JPL Solar System Dynamics Group — <https://ssd.jpl.nasa.gov/horizons/>

- **NASA PGDA Product 69 — Lunar South Polar Average Solar and Earth Visibility (`AVGVISIB`):**
  - Files: `AVGVISIB_85S_060M_201608.TIF` (Sun) and `AVGVISIB_85S_060M_201608_EARTH.TIF` (Earth) (Erwan Mazarico et al., 2011; NASA GSFC).
  - Role: **Validation only** (`pipeline/validation/product69_compare.py`, `docs/VALIDATION.md` §2), cross-checked against `149,040` hourly samples across `2024–2040` for all four curated south-polar sites.
  - Source: NASA Planetary Geodesy Data Archive (PGDA), Product 69 — <https://pgda.gsfc.nasa.gov/products/69>

---

## 4. Visual Rendering Textures (WebGL2 Globe Display Only)

- **NASA Scientific Visualization Studio — CGI Moon Kit (SVS 4720):**
  - Files: `lroc_color_poles_4k.tif` (LROC imagery) and `ldem_16_uint.tif` (LOLA elevation derived into `moon_slope_4k.jpg` by `tools/build_textures.py`).
  - Role: Offline WebGL2 lunar sphere texture rendering (`web/public/textures/moon_*.jpg`). Used for 3D visual context only, not quantitative horizon calculations.
  - Source: NASA Scientific Visualization Studio — <https://svs.gsfc.nasa.gov/4720/>

- **NASA Earth Observatory — Blue Marble Next Generation (December 2004):**
  - File: `world.topo.bathy.200412.3x5400x2700.jpg` -> `web/public/textures/earth_day_4k.jpg`.
  - Credit: NASA Earth Observatory / Reto Stöckli (NASA Goddard Space Flight Center), MODIS Terra composite.
  - Source: NASA Visible Earth / Science Assets — <https://visibleearth.nasa.gov/>

- **NASA Earth Observatory — Black Marble 2016:**
  - File: `BlackMarble_2016_01deg.jpg` -> `web/public/textures/earth_night_2k.jpg`.
  - Credit: Joshua Stevens (NASA Earth Observatory), using Suomi NPP VIIRS data processed by Miguel Román (NASA Goddard Space Flight Center).
  - Source: NASA Visible Earth (Record `144898`) — <https://visibleearth.nasa.gov/images/144898/>

- **Reference Exploration & Background Tools:** NASA Moon Trek (<https://trek.nasa.gov/moon/>), LROC Quickmap (<https://quickmap.lroc.asu.edu/>), and CSA Moon Exploration (<https://www.asc-csa.gc.ca/eng/astronomy/moon-exploration/>).
