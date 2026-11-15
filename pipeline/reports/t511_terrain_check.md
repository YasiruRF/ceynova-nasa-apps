# T5.11 terrain checks

Generated 2026-11-15T10:02:33Z by `python -m pipeline.horizon.t511_check`. Do not edit by hand.

Consistency checks between NASA products, not validation against an independent measurement.

## 1. Seam: SLDEM2015 (512 px/deg) minus LOLA LDEM_60S_60MPP_ADJ, ground height

Grid of 0.125 deg over +/-0.5 deg around each point, nearest cell in each product.

| Around | Points | Median (m) | Median abs (m) | 90th pct abs (m) |
|---|---|---|---|---|
| -57, 45 E | 81 | -0.7 | 3.8 | 8.6 |
| -57, 135 E | 81 | -0.1 | 3.3 | 11.1 |
| -57, 225 E | 81 | -2.8 | 5.5 | 15.8 |
| -57, 315 E | 81 | +0.4 | 2.8 | 9.9 |

A median near zero means the two products share georeferencing, units (after km to m) and height reference; the spread is the difference between a 59 m merged LOLA+Kaguya product and a 60 m LOLA-only interpolation, read at nearest cells.

## 2. Polar sites: 60 m patch against the 20 m DEM

| Site | Complete rays 20 m | Complete rays 60 m | Ground 20 m (m) | Ground 60 m (m) | Rays compared | Median abs (deg) | Max abs (deg) | Highest horizon 60 m (deg) |
|---|---|---|---|---|---|---|---|---|
| `im1_odysseus` | 367/720 | 720/720 | 2592.0 | 2591.8 | 367 | 0.024 | 0.181 | 11.06 |
| `peak_near_cabeus_b_pcb01` | 587/720 | 720/720 | 3626.3 | 3626.5 | 587 | 0.066 | 0.416 | 8.71 |

## 3. New 20 m Artemis III sites against NASA PGDA product 69 (independent)

Product 69 (Mazarico et al. 2011) gives average Sun and Earth visibility from LOLA terrain; ours is 2024-2040 hourly from the committed ephemeris and the medium horizon file, as in `pipeline/validation/product69_table.md` for the four original sites. The periods differ (product 69 averages its own span), so close agreement, not equality, is expected.

As for the original sites (Peak near Shackleton's Sun differs by +29.6 points there), a point on a rim sits where product 69's 60 m pixels change steeply, so the 3x3 neighbourhood range is shown with each pixel value.

| Site | Sun, product 69 pixel (3x3 range) | Sun, ours centre (cautious to optimistic) | Earth, product 69 pixel (3x3 range) | Earth, ours centre (cautious to optimistic) |
|---|---|---|---|---|
| `haworth_hw01` | 49.3% (26.5%-54.1%) | 54.5% (50.6%-63.5%) | 64.6% (57.3%-71.5%) | 59.5% (58.3%-65.7%) |
| `mons_mouton_plateau_mmp01` | 38.3% (33.1%-40.0%) | 37.8% (35.8%-41.4%) | 61.1% (58.8%-63.1%) | 57.9% (56.7%-64.0%) |
| `nobile_rim_1_nr101` | 54.2% (49.0%-68.3%) | 73.4% (69.8%-81.3%) | 66.4% (52.3%-75.3%) | 67.3% (65.9%-74.5%) |
| `nobile_rim_2_nr201` | 45.8% (41.3%-46.3%) | 45.2% (44.3%-46.9%) | 61.4% (55.2%-75.9%) | 76.1% (74.4%-88.2%) |
| `de_gerlache_rim_2_dgr201` | 60.9% (49.0%-68.0%) | 68.2% (64.8%-73.5%) | 54.1% (46.6%-60.4%) | 54.5% (53.3%-60.5%) |
| `slater_plain_sp01` | 43.5% (37.9%-43.5%) | 40.4% (36.7%-46.6%) | 42.2% (32.9%-43.5%) | 38.8% (37.5%-44.7%) |

## 4. Every T5.11 horizon file (medium class, 2 m)

| Site | Tier | DEM product | Resolution (m) | Valid | Lowest (deg) | Highest (deg) |
|---|---|---|---|---|---|---|
| `apollo11` | terrain_60m | SLDEM2015 | 59.2 | 720/720 | -0.44 | 2.39 |
| `apollo15` | terrain_60m | SLDEM2015 | 59.2 | 720/720 | 0.42 | 13.59 |
| `apollo17` | terrain_60m | SLDEM2015 | 59.2 | 720/720 | 0.28 | 14.21 |
| `change4` | terrain_60m | SLDEM2015 | 59.2 | 720/720 | -0.07 | 3.00 |
| `blue_ghost_1` | terrain_60m | SLDEM2015 | 59.2 | 720/720 | 0.07 | 2.36 |
| `im1_odysseus` | terrain_60m | LDEM_60S_60MPP_ADJ | 60.0 | 720/720 | -0.24 | 11.06 |
| `haworth_hw01` | terrain_20m | LDEM_80S_20MPP_ADJ | 20.0 | 720/720 | -2.60 | 4.03 |
| `mons_mouton_plateau_mmp01` | terrain_20m | LDEM_80S_20MPP_ADJ | 20.0 | 720/720 | -0.58 | 5.52 |
| `nobile_rim_1_nr101` | terrain_20m | LDEM_80S_20MPP_ADJ | 20.0 | 720/720 | -5.46 | 1.61 |
| `nobile_rim_2_nr201` | terrain_20m | LDEM_80S_20MPP_ADJ | 20.0 | 720/720 | -2.19 | 7.88 |
| `de_gerlache_rim_2_dgr201` | terrain_20m | LDEM_80S_20MPP_ADJ | 20.0 | 720/720 | -2.49 | 2.28 |
| `slater_plain_sp01` | terrain_20m | LDEM_80S_20MPP_ADJ | 20.0 | 720/720 | -1.17 | 3.36 |
| `peak_near_cabeus_b_pcb01` | terrain_60m | LDEM_60S_60MPP_ADJ | 60.0 | 720/720 | -4.30 | 8.71 |
| `cx_tycho` | terrain_60m | SLDEM2015 | 59.2 | 720/720 | 4.47 | 12.36 |
| `cx_copernicus` | terrain_60m | SLDEM2015 | 59.2 | 720/720 | 3.25 | 9.59 |
| `cx_aristarchus_1` | terrain_60m | SLDEM2015 | 59.2 | 720/720 | -2.08 | 14.58 |
| `cx_marius_hills` | terrain_60m | SLDEM2015 | 59.2 | 720/720 | -0.43 | 3.96 |
| `cx_reiner_gamma` | terrain_60m | SLDEM2015 | 59.2 | 720/720 | 0.54 | 4.91 |
| `cx_gruithuisen` | terrain_60m | SLDEM2015 | 59.2 | 720/720 | -0.28 | 12.00 |
| `cx_alphonsus` | terrain_60m | SLDEM2015 | 59.2 | 720/720 | -0.09 | 5.09 |
| `cx_mare_crisium` | terrain_60m | SLDEM2015 | 59.2 | 720/720 | -1.29 | 9.24 |
| `cx_orientale_1` | terrain_60m | SLDEM2015 | 59.2 | 720/720 | 0.29 | 5.25 |
| `cx_tsiolkovsky` | terrain_60m | SLDEM2015 | 59.2 | 720/720 | 0.26 | 14.08 |

## Limits

- SLDEM2015 patches use 59 m data within 30 km of the site and 118 m data beyond (`pipeline/horizon/patches.py`).
- The 60 m margin (0.4 deg) is a starting guess between the 20 m and 80 m guesses, not tuned (CONTRACTS section 1).
- New site coordinates come from the IAU Moon 2000 system of their source files and are taken as MOON_ME without conversion (unverified).
