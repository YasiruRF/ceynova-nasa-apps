# Horizon engine check on the real DEMs (T1.5)

Generated 2026-11-14T08:44:22Z by `python -m pipeline.horizon.check`. Do not edit by hand; rerun the script. Timings vary by machine.

Test point: the Shackleton rim point from T1.2 (latitude -89.77978, east longitude -156.36202), observer height 2 m, 720 azimuths (0.5 degree step), 150 km range unless said otherwise.

## 1. Cost and result on the 20 m DEM

- One complete horizon took **1.4 s** and read **15,562,417 cells**, 1.7 percent of the 924,160,000 cells in the file. The whole DEM is never loaded.
- Resolution levels used (factor, nearest and farthest distance in metres): 1x (20 to 19963), 2x (20003 to 39933), 4x (40013 to 79879), 8x (80038 to 149887).
- 720 of 720 azimuths valid. Horizon elevation ranges from -2.55 to 1.05 degrees (mean -1.27); the highest is toward azimuth 31.5.
- Surface height at the site from the 20 m DEM: 1737.3 m; from the 5 m Site04 tile: 1737.7 m (two independent products).

## 2. Using overviews instead of full resolution

Out to 40 km, with overviews against forced full resolution: largest difference **0.0071 degrees**, mean 0.00022 degrees; cells read 8,016,008 against 15,984,004. One point only; the range sensitivity belongs to T6.1.

## 3. The 80 m DEM against the 20 m DEM at the same point

Largest difference **1.37 degrees**, mean 0.133, median 0.002. The 80 m result took 0.7 s and read 7,534,642 cells. The cause was not investigated; a coarser grid smoothing narrow ridges is the likely reason, but that is a guess. It bears on the 0.5 degree margin of the 80 m tier (T6.1 tunes the margins).

## 4. Where the DEM data ends

Walking north along a meridian, the last latitude that still has data and the first that does not (the 20 m DEM; scanned to 75 S):

| East longitude | Data continues to (latitude) | First missing at |
|---|---|---|
| 0 | -80.02 | -80.00 |
| 90 | -80.02 | -80.00 |
| 180 | -80.02 | -80.00 |
| -90 | -80.02 | -80.00 |
| 29.1957 | -78.56 | -78.54 |
| 45 | -75.90 | -75.88 |

The file is a square of ±304 km around the pole and the data fills it, so along the four map axes the data stops at 80.0 S, but elsewhere it continues further north. Terrain character in rings around the pole (coarse overview of the 20 m DEM):

| Ring from the pole (km) | Latitude range | Missing cells | Mean slope (deg) | Mean height (m) | Cells |
|---|---|---|---|---|---|
| 250 to 280 | -80.79 to -81.77 | 0.000 | 7.35 | -1799 | 30,452 |
| 280 to 304 | -80.00 to -80.79 | 0.000 | 6.76 | -1604 | 26,896 |
| 304 to 330 | -79.15 to -80.00 | 0.000 | 6.77 | -1682 | 20,668 |
| 330 to 360 | -78.17 to -79.15 | 0.000 | 6.31 | -1705 | 14,880 |
| 360 to 400 | -76.87 to -78.17 | 0.000 | 6.79 | -1317 | 10,600 |
| 400 to 440 | -75.92 to -76.87 | 0.000 | 4.52 | -2272 | 2,268 |

The 80 S circle is at 304 km. There is no gap and no step across it, and the slope statistics are similar on both sides, so the data beyond the circle looks like terrain and not filler. **Its origin and quality are unverified.**

## 5. Rays that leave the DEM (150 km range)

| Site | 80 m DEM: valid of 720 | 20 m DEM: valid of 720 | Partial | Rays with no sample (NaN) |
|---|---|---|---|---|
| 80.5 S, 0 E (inside the circle, 15 km from its edge) | 383 | 383 | yes | 0 |
| IM-1 touchdown (docs: LROC/NASA) | 367 | 367 | yes | 0 |
| IM-2 touchdown (docs: LROC) | 720 | 720 | no | 0 |
| Shackleton rim point (T1.2) | 720 | 720 | no | 0 |

An invalid azimuth keeps the largest angle found before the ray left the DEM (a lower bound), or NaN when it left before the first sample. It is never filled with 0.
