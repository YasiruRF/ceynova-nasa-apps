# Horizon files check (T1.6)

Generated 2026-11-14T09:41:27Z by `python -m pipeline.horizon.files_check`. Do not edit by hand; rerun the script.

Files: `data/horizon/<site>_medium.json`, observer height 2 m (the default from `Part03`, an **assumption** until T1.8 delivers sourced heights), 0.5 degree step, 150 km range, 20 m DEM. Plot: `pipeline/reports/horizon_profiles.svg`.

## 1. The numbers

| File | Latitude | East longitude | Valid azimuths | Horizon min (deg) | max | mean | Largest step between neighbours (deg) | 99th percentile step | Bytes |
|---|---|---|---|---|---|---|---|---|---|
| `im2_mons_mouton_medium.json` | -84.7906 | 29.1957 | 720 of 720 | -1.47 | 4.07 | 1.17 | 0.12 | 0.109 | 9,292 |
| `malapert_massif_medium.json` | -85.98865 | 2.07335 | 720 of 720 | -2.69 | -0.07 | -1.79 | 0.17 | 0.097 | 9,826 |
| `peak_near_shackleton_medium.json` | -88.80778 | 123.74391 | 720 of 720 | -2.75 | -0.28 | -1.68 | 0.20 | 0.172 | 9,821 |
| `shackleton_rim_medium.json` | -89.77978 | -156.36202 | 720 of 720 | -2.55 | 1.05 | -1.27 | 0.19 | 0.175 | 9,782 |

- Every azimuth is valid in every file: **yes**. No file lists an invalid azimuth, so none is filled or flagged.
- Every horizon lies between -5 and +10 degrees: **yes**.
- Two sites (Peak near Shackleton, Malapert massif) have a horizon at or below 0 degrees in every direction. That fits how their points were chosen: the highest ground in their tiles (T1.4). It is an observation, not a validation.
- A 2 m observer on a smooth sphere would see a horizon at -0.087 degrees. The sites sit at or near high ground, so looking down into lower terrain gives lower values than that; that is the expected direction.
- The step from one 0.5 degree azimuth to the next is usually small (99th percentile in the table); the largest step is where a ridge edge or crater rim crosses the line of sight. `Part07` listed jaggedness at this step as unseen; these numbers are what it looks like.

## 2. Independent read of the DEM

At 12 azimuths per site (every 30 degrees), out to 40 km, the engine's horizon is compared with a slow calculation whose cell positions come only from rasterio's own `rowcol` and `xy` functions and whose ray positions come from the closed-form projection of `CONTRACTS` section 4. A convention error shared by the engine and its synthetic tests (a half-pixel shift, a flipped axis) would show here.

| Site | Largest difference (deg) | Mean absolute difference | Mean signed difference |
|---|---|---|---|
| im2_mons_mouton | 0.0002 | 0.00002 | -0.00002 |
| malapert_massif | 0.0000 | 0.00000 | +0.00000 |
| peak_near_shackleton | 0.0011 | 0.00011 | -0.00009 |
| shackleton_rim | 0.0021 | 0.00026 | -0.00026 |

**Sensitivity to how heights are read.** The same comparison with nearest-cell heights (no interpolation) instead of bilinear. This changes the site height by a fraction of a metre and also every height along the rays:

| Site | Site height: engine (bilinear) / nearest cell (m) | Largest difference (deg) | Mean signed difference |
|---|---|---|---|
| im2_mons_mouton | 5321.91 / 5322.05 | 0.034 | +0.0026 |
| malapert_massif | 5173.00 / 5173.04 | 0.357 | -0.0831 |
| peak_near_shackleton | 1648.52 / 1648.54 | 0.209 | -0.0451 |
| shackleton_rim | 1737.35 / 1737.18 | 0.749 | -0.1392 |

Choosing nearest-cell instead of interpolated heights moves the horizon by up to 0.75 degrees at the rim point and by 0.2 to 0.4 degrees at two other sites, more than the 0.25 degree margin of the 20 m tier. The nearest terrain sets the horizon at these points, so the result depends on how a 20 m cell is read; the margin does not cover that. This is for T6.1 to weigh when it tunes the margins. The cause was not isolated further (for example, how much of it is the site height alone).

## 3. 20 m against 80 m

The same site and observer on the 80 m DEM (the backend's product), against the committed 20 m file, over 150 km:

| Site | Largest difference (deg) | Mean | Median | Valid azimuths on the 80 m DEM |
|---|---|---|---|---|
| im2_mons_mouton | 0.08 | 0.008 | 0.003 | 720 of 720 |
| malapert_massif | 0.50 | 0.095 | 0.067 | 720 of 720 |
| peak_near_shackleton | 0.22 | 0.048 | 0.014 | 720 of 720 |
| shackleton_rim | 1.37 | 0.133 | 0.002 | 720 of 720 |

Where they differ the 80 m DEM is the coarser one; the cause was not investigated. It bears on the 0.5 degree margin of the 80 m tier (T6.1).

## 4. How the file is used (illustration, not a validation)

The Sun and Earth at the two T1.2 times against the Shackleton rim horizon, using the contract's upper-limb rule with a 0.25 degree margin (a starting guess, tuned in T6.1). Sun radius 695,700 km; Earth's disk uses the 6371 km mean radius (an assumption).

| UTC | Body | Azimuth | Elevation | Angular radius | Horizon there | Clearance | State |
|---|---|---|---|---|---|---|---|
| 2026-11-14 12:00 | Sun | 276.88 | 1.583 | 0.270 | -1.106 | +2.959 | clear (Sun above terrain horizon) |
| 2026-11-14 12:00 | Earth | 154.43 | -4.320 | 0.900 | -0.698 | -2.721 | blocked (Line of sight to Earth) |
| 2026-11-21 12:00 | Sun | 191.74 | 1.323 | 0.269 | -0.666 | +2.259 | clear (Sun above terrain horizon) |
| 2026-11-21 12:00 | Earth | 149.59 | 4.696 | 0.975 | -1.332 | +7.003 | clear (Line of sight to Earth) |

Line of sight is not a communication link, and a clear Sun is not delivered power.
