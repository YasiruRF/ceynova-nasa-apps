# data/

Raw reference data used by `pipeline/` and `backend/`. **Nothing in `kernels/`, `dem/` or `validation/` is committed** (see `.gitignore`); these are downloaded with the commands in `docs/Prerequisites.md` and treated as read-only.

Retrieved: 2026-11-14 (UTC dates), by P3, task T0.2. Every size below was checked with `stat -c '%s'` against the table in `docs/Prerequisites.md` section 5 (the Site04 tile against its listing size).

## kernels/ (NAIF SPICE, `https://naif.jpl.nasa.gov/pub/naif/generic_kernels`)

| File | Bytes | Matches docs |
|---|---|---|
| `de440s.bsp` | 32,726,016 | yes |
| `moon_pa_de440_200625.bpc` | 12,863,488 | yes |
| `moon_de440_250416.tf` | 19,478 | yes |
| `moon_assoc_me.tf` | 8,468 | yes |
| `naif0012.tls` | 5,257 | yes |
| `pck00011.tpc` | 131,226 | yes |

## dem/ (LOLA DEMs, `https://pgda.gsfc.nasa.gov/data/LOLA_20mpp/`)

| File | Bytes | Matches docs |
|---|---|---|
| `LDEM_80S_80MPP_ADJ.TIF` | 189,158,392 | yes |
| `LDEM_80S_20MPP_ADJ.TIF` | 2,696,082,051 | yes |
| `Site04_final_adj_5mpp_surf.tif` (PGDA product 78, `https://pgda.gsfc.nasa.gov/data/LOLA_5mpp/Site04/`, added in T1.2) | 40,980,806 | yes |
| `Site07_final_adj_5mpp_surf.tif` (PGDA product 78, `.../LOLA_5mpp/Site07/`, added in T1.4) | 40,980,808 | yes |
| `Site23_final_adj_5mpp_surf.tif` (PGDA product 78, `.../LOLA_5mpp/Site23/`, added in T1.4) | 70,586,804 | yes |

Checked by opening them with `rasterio`: the 20 m DEM is 30400 x 30400 pixels at 20 m with overviews (factors 2, 4, 8, 16 present); the Site04 and Site07 tiles are 3200 x 3200 pixels at 5 m and the Site23 tile is 4200 x 4200 (all read in full, no missing values). The first Site23 download stopped at 62,198,712 bytes and was resumed to the full size; the server answered 503 a few times meanwhile. The tile name is `Site04` with a capital S; `SITE04` returns an HTML error page of 3,789 bytes with HTTP 200.

## validation/ (PGDA product 69, `https://pgda.gsfc.nasa.gov/data/MoonIllumination`)

| File | Bytes | Matches docs |
|---|---|---|
| `AVGVISIB_85S_060M_201608.TIF` | 33,994,464 | yes |
| `AVGVISIB_85S_060M_201608_EARTH.TIF` | 24,862,958 | yes |

## Storage note (P3's machine only)

The project drive had too little free space for the 20 m DEM (2.7 GB), so `data/dem` is a Windows directory junction to `C:\CeyNovaData\dem`. Repository paths are unchanged. Other team members download into `data/dem` normally. Recreate the junction with:

```
mklink /J data\dem C:\CeyNovaData\dem
```

## Environment

`.venv` (Python 3.12.4) with spiceypy 8.4.0, numpy 2.5.4, rasterio 1.5.2, numba 0.68.1, fastapi 0.162.7, uvicorn 0.54.0. All installed from prebuilt wheels (`pip install --only-binary=:all:`); no package needed compiling. openpyxl and pytest were also installed for the tracker script and tests.

## Not downloaded in this task

Optional `LDEM_80S_40MPP_ADJ.TIF` (716,299,920 bytes), only if the 80 m result looks too coarse near a site. The other 5 m site tiles (PGDA product 78) and the 75 degree south 30 m DEM are later tasks.

## ephemeris/ (generated, committed) — storage note (T5.7)

Generated with `python -m pipeline.ephemeris.generate --years <range>` from the kernels above (SPICE, `LT+S`, `MOON_ME`; CONTRACTS section 2). Each file is about 491 KB.

| Years | Why | Task |
|---|---|---|
| 1969-1972 | Apollo 11, 15 and 17 landing dates | T5.7 |
| 2019 | Chang'e-4 landing date | T5.7 |
| 2024-2034 | mission-planning default range | T1.3 |
| 2035-2040 | later planning dates | T5.7 |

**Decision:** these 22 files (about 10.8 MB) are committed and deployed with the app. The other years of kernel coverage (1973-2018, 2020-2023, 2041-2150; about 78 MB) are **not generated**: they are not needed by any curated site or quick-jump, and committing them would roughly octuple the repository. A date in a year without a file is refused with a clear message ("Ephemeris for <year> has not been generated yet"); nothing is extrapolated. To add a year, run the generator for it and add it to `EPHEMERIS_COVERAGE_YEARS` in `web/src/core/config.ts` and to `YEARS` in `pipeline/tests/test_ephemeris_files.py`.

Before 1972 UTC was not defined by leap seconds, so the 1969-1971 sample times are approximate by a few seconds (well under 0.01 degrees of sky motion; Part05).

## horizon/ (generated, committed) — lander classes and IM-1 note (T1.8, T5.8)

- `data/lander_classes.json` defines the `small` (1.5 m, 1.0 m²), `medium` (2.0 m, 2.0 m²), and `large` (5.0 m, 6.0 m²) example presets (`"example": true`, `source: null` per `Part03` and `Part10`).
- `im1_odysseus` (`-80.13°`, `1.44°E`) lies ~3.9 km from the northern edge of `LDEM_80S_20MPP_ADJ.TIF` (only 367/720 rays reach 150 km). T5.8 read `LDEM_75S_30MPP_ADJ.TIF` (PGDA product 90, `https://pgda.gsfc.nasa.gov/data/LOLA_20mpp/LDEM_75S_30MPP_ADJ.TIF`, 2,802,850,273 bytes) remotely, without downloading it: same product family as the 20 m file, ground heights agree to 0.10 m at IM-1, all 720 rays reach 150 km, and the horizon matches the 20 m one to at most 0.157° on the 367 shared rays (`pipeline/reports/im1_dem75_check.md`). IM-1's terrain horizon reaches about 11°. `im1_odysseus` still stays `"tier": "geometric"`: the contract has no 30 m tier and this is a consistency check, not a validation.
- Since T5.11, `data/horizon/` holds the three class files for every one of the 27 sites (81 files): 20 m files from `LDEM_80S_20MPP_ADJ` and 60 m files from per-site patches in `data/dem/patches/<site>.tif` (not committed; rebuild with `python -m pipeline.horizon.patches --sites <ids>`, about 1.5 minutes per SLDEM2015 site over the network, about 100-120 MB each on disk). The paragraph below describes the original 12 files.
- `data/horizon/` holds `small` (1.5 m), `medium` (2 m) and `large` (5 m) files for the four terrain sites (`shackleton_rim`, `peak_near_shackleton`, `malapert_massif`, `im2_mons_mouton`), 12 in all, generated in T5.8 by `python -m pipeline.horizon.generate --classes small,medium,large` from the 20 m DEM; the generator reads the heights from `data/lander_classes.json`. `web/src/data/science.ts` still falls back to `createGeometricHorizon` when a class file is absent.
