# CeyNova Validation Report

This report records the independent numerical and geophysical checks run against CeyNova's SPICE ephemeris, terrain ray-march horizons, interpolation math, and boundary margins. Differences are reported and explained without tuning results to force artificial agreement.

---

## 1. JPL Horizons Cross-Check (`pipeline/validation/horizons_compare.py`)

CeyNova computes Moon-centred Sun and Earth vectors in the `MOON_ME` frame via `spiceypy.spkpos(..., 'MOON_ME', 'LT+S', 'MOON')` (`de440s.bsp`, `moon_pa_de440_200625.bpc`, `moon_de440_250416.tf`, `naif0012.tls`, `pck00011.tpc`). Outputs were checked directly against JPL Horizons across **80 pairwise comparisons** (`5` sites × `2` UTC epochs × `2` bodies × `4` quantities: azimuth, elevation, distance, angular radius) at both `0 m` baseline and production terrain ground elevation + `2.0 m` observer height (`pipeline/validation/horizons_table.md`, `pipeline/validation/production_height_table.md`):

- **Maximum absolute azimuth difference:** `0.000000793°`
- **Maximum absolute elevation difference:** `0.000020872°` (`0 m` baseline) and `0.000020939°` (production height)
- **Light-time frame epoch sensitivity:** Evaluating `MOON_ME` rotation at the observer's epoch rather than the light-time-corrected epoch is essential; reversing that order shifts solar position by up to `0.075°` (`pipeline/geometry.py`).
- **Stated body-radius assumption:** `web/src/core/geometry.ts` uses `EARTH_DISK_RADIUS_KM = 6371.0` km (mean volumetric Earth radius, labelled `assumption` per `docs/CONTRACTS.md` §1), whereas JPL Horizons reports Earth's equatorial radius (`6378.137` km in `pipeline/geometry.py`).

---

## 2. 17-Year Hourly Comparison vs PGDA Product 69 (`pipeline/validation/product69_compare.py`)

CeyNova's hourly Sun and Earth visibility fractions across **2024–2040** (`149,040` UTC whole-hour steps from `data/ephemeris/2024.bin..2040.bin`) combined with `data/horizon/*_medium.json` (`20 m` LOLA south-polar DEM, `2.0 m` observer height, `±0.25°` margin) were compared against NASA PGDA Product 69 (`AVGVISIB_85S_060M_201608.TIF` for Sun and `AVGVISIB_85S_060M_201608_EARTH.TIF` for Earth; `60 m` resolution, `5058 × 5058` south-polar stereographic `R = 1,737,400.0` m, pixel scale `4e-5`, covering `2009-07-13` to `2013-07-18`).

All four south-polar curated sites lie inside the square `±151.74 km` Product 69 extent (`im2_mons_mouton` lies beyond the inscribed 85°S circle at `r = 158.1 km`, but at `29.196° E` projects to `(x = +77.1 km, y = +138.0 km)`, inside pixel `r=229, c=3814`). Full run output in `pipeline/validation/product69_table.md`:

| Site | Body | P69 Pixel (`60 m`) | P69 3×3 Min–Max | CeyNova Centre (`el > h`) | CeyNova Upper Limb (`el + r > h`) | CeyNova Cautious (`+0.25°`) | CeyNova Optimistic (`−0.25°`) | Diff (`Centre − P69`) |
|---|---|---|---|---|---|---|---|---|
| `shackleton_rim` (-89.780°, -156.362°) | Sun | 85.19% (r=2630, c=2484) | 6.26%–85.19% | 80.69% | 86.58% | 75.07% | 91.43% | −4.50 pp |
| `shackleton_rim` (-89.780°, -156.362°) | Earth | 55.03% (r=2630, c=2484) | 29.31%–55.03% | 51.73% | 56.30% | 50.54% | 57.52% | −3.30 pp |
| `peak_near_shackleton` (-88.808°, 123.744°) | Sun | 54.24% (r=2863, c=3030) | 54.24%–85.96% | 83.81% | 87.17% | 80.25% | 90.04% | +29.57 pp |
| `peak_near_shackleton` (-88.808°, 123.744°) | Earth | 54.36% (r=2863, c=3030) | 45.98%–57.05% | 53.12% | 57.73% | 51.91% | 58.96% | −1.24 pp |
| `malapert_massif` (-85.989°, 2.073°) | Sun | 60.44% (r=502, c=2602) | 54.70%–70.29% | 67.06% | 71.27% | 63.23% | 74.47% | +6.62 pp |
| `malapert_massif` (-85.989°, 2.073°) | Earth | 75.78% (r=502, c=2602) | 65.17%–87.60% | 79.94% | 90.31% | 77.99% | 95.25% | +4.16 pp |
| `im2_mons_mouton` (-84.791°, 29.196°) | Sun | 45.10% (r=229, c=3814) | 40.26%–46.89% | 45.05% | 46.79% | 43.72% | 48.18% | −0.06 pp |
| `im2_mons_mouton` (-84.791°, 29.196°) | Earth | 92.08% (r=229, c=3814) | 79.51%–93.12% | 80.96% | 92.91% | 78.92% | 97.28% | −11.12 pp |

### Explanation of Observed Differences

1. **Sub-60 m ridge and rim sensitivity (`peak_near_shackleton` +29.57 pp vs single centre pixel):** `peak_near_shackleton` and `shackleton_rim` are representative points placed on steep ridges and crater rims (`Site04_final_adj_5mpp_surf.tif` 5 m maxima). Across just one `60 m` pixel shift in the 3×3 Product 69 neighborhood, solar visibility swings from `54.24%` to `85.96%` at `peak_near_shackleton` and from `6.26%` to `85.19%` into Shackleton crater floor. CeyNova's `20 m` DEM resolution (`83.81%` Sun centre at `peak_near_shackleton`, `80.69%` at `shackleton_rim`) tracks the peak pixel value closely rather than the adjacent flank pixel.
2. **Centre vs finite upper limb (`~1°` Earth angular radius):** Product 69 integrates visible disc fractions rather than binary disc centres. At shallow polar inclinations, Earth's `~1°` radius creates an `4.6–12.0 pp` span between `Centre` and `Upper limb`. Every Product 69 Earth measurement except `im2_mons_mouton` (`92.08%`, which sits near `Upper limb = 92.91%` and well inside the 3×3 neighborhood `79.51%–93.12%`) and `malapert_massif` falls tightly within CeyNova's `[Centre, Upper limb]` or 3×3 physical envelope; at `im2_mons_mouton`, `Sun` agrees to `-0.06 pp`.
3. **Evaluation window & observer mast height:** Product 69 spans 4 years (`2009–2013`), whereas this evaluation spans `17` years (`2024–2040`, near one 18.6-year nodal regression cycle) and elevates the observer `+2.0 m` above the local DEM cell (`0 m` in Product 69).

---

## 3. Margin Tuning and Rationale (`web/src/core/config.ts`)

Final uncertainty margins (`MARGIN_DEG` in `web/src/core/config.ts`) govern `Clear` / `Marginal` / `Blocked` states and conservative **Confirmed** scoring in Find Sites & Challenges:

| Fidelity tier | `MARGIN_DEG` | Classification / Basis | Rationale |
|---|---|---|---|
| `terrain_20m` | `0.25°` | Tuned **assumption** backed by 20 m sensitivity (`pipeline/reports/horizon_files.md`) | Nearest-cell vs bilinear observer placement alone shifts horizon angles by `0.034°` (`im2_mons_mouton`), `0.209°` (`peak_near_shackleton`), `0.357°` (`malapert_massif`), and `0.749°` (`shackleton_rim`). `0.25°` (~one solar angular radius) flags sub-pixel ridge uncertainty as `Marginal` without collapsing genuinely clear polar summits. |
| `terrain_80m` | `0.50°` | Tuned **assumption** backed by 20 m vs 80 m coarsening (`pipeline/reports/horizon_check.md`) | Coarsening `20 m` LOLA tiles to `80 m` introduces a `0.133°` mean shift and up to `1.37°` peak discrepancy at steep rims; doubling the `20 m` margin reflects this coarser resolution. |
| `geometric` | `0.05°` | Tuned **assumption** (numerical / ephemeris envelope) | A smooth sphere has zero terrain roughness uncertainty; `0.05°` exceeds the `2.1e-05°` Horizons offset and `2.57e-06°` Catmull-Rom error by >2,000× while still separating razor-thin `0°` limb grazes as `Marginal`. |

---

## 4. Ephemeris Interpolation Error (`pipeline/reports/ephemeris_check.md`)

`data/ephemeris/<year>.bin` stores `MOON_ME` vectors every `1800 s` (half-hour) with `PAD = 2` boundary samples so browser-side uniform Catmull-Rom cubic interpolation runs within one year file (`web/src/core/ephemeris.ts`). Across **270,050** independent checks against direct SPICE evaluations, the worst observed elevation interpolation error is **`2.57e-06°`**, roughly four orders of magnitude below the `0.01°` acceptance gate.

---

## 5. Ray-March Range and Overview-Band Sensitivity (`pipeline/reports/horizon_check.md`)

Terrain horizon profiles march out to **`150 km`** across progressive spatial overview bands (`1× / 2× / 4× / 8×` pixel binning beyond near-field rings):

- **Curvature dip:** Over the spherical reference (`R = 1,737.4 km`), the lunar horizon drops by `-0.66°` at `40 km` and `-2.47°` at `150 km`, so far-field massifs must still be sampled rather than truncated at `40 km`.
- **Overview-band error & runtime:** Coarser `2×/4×/8×` overview rings agree with brute-force `1×` marching within **`0.0071°` max** (`0.00022°` mean out to `40 km`), while reducing `20 m` profile generation cost to **`1.4 s`** per point (`15,562,417` cells sampled, `1.7%` of full grid).

---

## 6. DEM-Edge Effects, Coverage Boundaries, and Open Checks

- **South-polar DEM edge (`±304 km`, ~`80°S–90°S`):** `im1_odysseus` (`-80.13°, 1.44°`) is close enough to the northern boundary of `LDEM_80S` that only `367/720` rays stay inside it. Since T5.11 its horizon comes from a 60 m patch of `LDEM_60S_60MPP_ADJ` (`terrain_60m`), with every ray complete, and is compared with the 20 m DEM on the rays both complete in `pipeline/reports/t511_terrain_check.md`. The same applies to `peak_near_cabeus_b_pcb01` (83.8°S).
- **Lander-class horizons (`T1.8`, `T5.8`):** `small` (`1.5 m`) and `large` (`5.0 m`) presets are configured in `data/lander_classes.json` (`example: true`) and `web/src/core/config.ts`, while bundled terrain horizon files provide `medium` (`2.0 m`). Generating `_small` and `_large` terrain profiles requires downloading the full 2.7 GB LOLA DEM (`data/README.md`).
- **Non-polar and 60 m sites (`T5.11`):** Apollo 11, 15, 17, Chang'e-4, Blue Ghost 1 and the ten Constellation regions use `terrain_60m` horizons from SLDEM2015 patches (59 m within 30 km of the site, 118 m beyond). Checks in `pipeline/reports/t511_terrain_check.md`: an SLDEM2015 against LOLA 60°S seam test of ground heights (georeferencing, km-to-m and datum), 60 m against 20 m horizons at IM-1 and PCB01, and the new 20 m Artemis III sites against PGDA product 69. These are consistency checks between NASA products; the 0.4° margin is untuned.
- **Pending manual hardware checks:** `T6.2` (unaided external usability test -> `docs/usability_notes.md`) and `T6.3` (real-phone thermal / WebGL2 FPS run) require physical participants/devices outside this offline environment and remain explicitly marked open rather than inferred.
