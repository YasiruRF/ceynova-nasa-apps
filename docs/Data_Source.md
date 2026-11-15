# Data Sources & Challenge Resources

## Codebase Datasets & Sources Summary

| Dataset / Source | Scope | Where Used | Why & How It's Used |
|---|---|---|---|
| **NASA NAIF SPICE Kernels** (`de440s.bsp`, `moon_pa_de440_200625.bpc`, `moon_de440_250416.tf`, `moon_assoc_me.tf`, `naif0012.tls`, `pck00011.tpc`) | Runtime | `pipeline/meta.tm`, `pipeline/ephemeris/generate.py`, `data/ephemeris/*.bin`, `web/vite.config.ts`, `web/src/data/ephemerisYears.ts`, `web/src/worker/intervals.worker.ts` | Generates 22 yearly `MOON_ME` ephemeris binaries (`1969–1972`, `2019`, `2024–2040`, `LT+S` aberration); lazy-fetched per year by the web worker to compute Sun/Earth positions. |
| **NASA LRO LOLA South Polar DEMs** (`LDEM_80S_20MPP_ADJ.TIF`, `LDEM_80S_80MPP_ADJ.TIF`) | Runtime & Backend | `data/dem/` (local), `pipeline/horizon/horizon.py`, `pipeline/horizon/generate.py`, `data/horizon/*.json`, `backend/main.py`, `web/src/data/scienceClient.ts`, `web/src/data/backendClient.ts` | Ray-marched (up to 150 km) into 12 pre-baked horizon profiles (`small`/`medium`/`large`) for the 4 curated south-polar sites, and queried live via `GET /horizon` for custom coordinates (`<= -80°` lat). |
| **NASA PGDA Product 78** (`Site04`, `Site07`, `Site23` 5 m DEMs) | Offline Pipeline | `data/dem/` (local), `pipeline/site_pick.py`, `data/sites.json` | Used to pick representative rim/summit coordinates for `shackleton_rim`, `peak_near_shackleton`, and `malapert_massif`. |
| **NSSDC / LRO, LROC / ASU & NASA LRO Releases** | Runtime | `data/sites.json`, `web/src/data/sites.ts`, `web/vite.config.ts` | Provides touchdown/target coordinates and landing dates for `apollo11`, `apollo15`, `apollo17`, `change4`, `blue_ghost_1`, `im1_odysseus`, and `im2_mons_mouton`. |
| **Lander Class Presets** (`small`, `medium`, `large`) | Runtime & Pipeline | `data/lander_classes.json`, `pipeline/horizon/generate.py` | Illustrative observer heights (`1.5 m`, `2.0 m`, `5.0 m`) and panel areas (`1.0`, `2.0`, `6.0 m²`) used when generating horizon profiles. |
| **IAU / USGS Gazetteer of Planetary Nomenclature** | Runtime (Display) | `web/src/data/lunarFeatures.json`, `web/src/data/lunarFeatures.ts` | Curated 14-feature GeoJSON subset for 3D Moon globe crater/mons/mare labels (kept separate from landing sites). |
| **NASA GSFC / SORCE Solar Constant** (`1361 W/m²`) | Runtime (Optional) | `web/src/core/power.ts` | Scaled by inverse-square Sun distance from the ephemeris for the optional educational solar input model. |
| **NASA SVS CGI Moon Kit (SVS 4720)** (`lroc_color_poles_4k.tif`, `ldem_16_uint.tif`) | Visual Texture Only | `web/public/textures/moon_color_4k.jpg`, `moon_slope_4k.jpg`, `web/src/gl/bodies.ts` | Resized/encoded for WebGL2 Moon sphere rendering and slope shading (not used for horizon math). |
| **NASA Earth Observatory Blue Marble & Black Marble 2016** | Visual Texture Only | `web/public/textures/earth_day_4k.jpg`, `earth_night_2k.jpg`, `web/src/gl/bodies.ts` | Resized for WebGL2 Earth day/night sphere rendering. |
| **NASA JPL Horizons System** | Validation Only | `pipeline/validation/horizons_compare.py`, `pipeline/reports/horizons_raw/` | Independent check of SPICE ephemeris accuracy (`<= 0.000021°` across 80 comparisons); never called at runtime. |
| **NASA PGDA Product 69** (`AVGVISIB_85S_060M_201608*.TIF`) | Validation Only | `data/validation/` (local), `pipeline/validation/product69_compare.py` | Cross-checks 2024–2040 average Sun/Earth visibility for the 4 curated south-polar sites; never used at runtime. |
| **NASA LRO `LDEM_75S_30MPP_ADJ.TIF`** (PGDA Product 90) | Consistency Check Only | `pipeline/horizon/dem75_check.py` | Read remotely once to verify `im1_odysseus` near the 80°S DEM edge (`im1_odysseus` stays `geometric` at runtime). |
| **SLDEM2015** (LOLA + Kaguya, 60°S–60°N) | Runtime (via generated files) | `pipeline/horizon/patches.py`, `data/horizon/*.json` | 150 km patches read by range requests for the `terrain_60m` sites between 55°S and 55°N (T5.11). |
| **LOLA `LDEM_60S_60MPP_ADJ`** (PGDA Product 90) | Runtime (via generated files) | `pipeline/horizon/patches.py` | 60 m patches for IM-1 and Peak near Cabeus B (T5.11). |
| **Wueller et al. 2026 landing sites** (Zenodo 17084058) and **NASA Constellation Regions of Interest** (LROC CX_TARGETS) | Site coordinates | `pipeline/sites/build.py`, `data/sites.json` | 7 Artemis III candidate sites and 10 candidate regions (T5.11). |

## NASA Data & Resources

- [**Quickmap**](https://quickmap.lroc.asu.edu/) — An interactive mapping tool developed by Arizona State University that provides access to high-resolution lunar imagery, topographic data, and other datasets from NASA's Lunar Reconnaissance Orbiter. Useful for exploring landing sites, visualising terrain, and understanding the topography of south pole regions.
- [**Moon Trek**](https://trek.nasa.gov/moon/) — NASA's interactive 3D visualisation tool for lunar exploration. Allows exploring the lunar surface, viewing topographic data, and visualising how terrain affects horizon positions at potential landing sites.
- [**Horizons System**](https://ssd.jpl.nasa.gov/horizons/) — Ephemeris computation tool developed by NASA's Jet Propulsion Laboratory that calculates the positions and velocities of celestial bodies, including the Sun and Earth as seen from any location on the Moon.

## Space Agency Partner Resources

### CSA (Canadian Space Agency)

- [**Moon Exploration**](https://www.asc-csa.gc.ca/eng/astronomy/moon-exploration/) — CSA's Moon Exploration portal covering past, current, and future lunar missions, scientific research, and Canada's participation in the Artemis program.

## Phase 5 Additions (from `CeyNova_Lunar_Datasets.xlsx`)

- **NASA CGI Moon Kit** (`T5.10`) — Global colour and elevation textures for offline 3D WebGL2 Moon rendering (reduced for browser delivery; not used for quantitative horizon calculations).
- **USGS / IAU Planetary Nomenclature (Lunar Feature Names)** (`T5.10`) — Approved crater and region names/reference points converted to a lightweight GeoJSON subset for map labels, kept separate from spacecraft landing-site coordinates.
- **SLDEM2015** (`T5.11`) — Merged LRO LOLA and Kaguya Terrain Camera elevation model (60°S–60°N, ~59 m/pixel), read as per-site patches for the `terrain_60m` horizons. See the T5.11 status note in `docs/PHASES.md`.

## Team Collected Links

- **NASA CLPS / Mission News:**
  - [NASA awards Intuitive Machines lunar south pole research delivery](https://www.nasa.gov/news-release/nasa-awards-intuitive-machines-lunar-south-pole-research-delivery/)
  - [More NASA science & tech will fly to Moon aboard future Firefly flight](https://www.nasa.gov/news-release/more-nasa-science-tech-will-fly-to-moon-aboard-future-firefly-flight/)
- **Visualisation & Reference:**
  - [NASA SVS 5038](https://svs.gsfc.nasa.gov/5038/)
  - [Space Apps 2025 — Astro Sweepers project](https://www.spaceappschallenge.org/2025/find-a-team/astro-sweepers-we-catch-what-space-leaves-behind/?tab=project) (reference submission format)
  - [Hirusha's ChatGPT thread](https://chatgpt.com/share/6af72bea-577c-83ee-a54b-74a5d0608851)
