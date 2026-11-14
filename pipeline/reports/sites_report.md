# Site catalogue (T1.4)

Generated 2026-11-14T08:23:35Z by `python -m pipeline.sites.build`. Do not edit by hand; rerun the script. Output: `data/sites.json`.

**Every site has `verified: false`.** It becomes true only after P1 independently checks the coordinates against the source URL (`docs/PHASES.md` T1.4). The table below is the checklist for that.

| # | Site | Latitude | East longitude | Kind | Tier | Source to check against |
|---|---|---|---|---|---|---|
| 1 | Shackleton rim (representative point) | -89.77978 | -156.36202 | representative | terrain_20m | https://pgda.gsfc.nasa.gov/products/78 (Site04_final_adj_5mpp_surf.tif) |
| 2 | Peak near Shackleton (representative point) | -88.80778 | 123.74391 | representative | terrain_20m | https://pgda.gsfc.nasa.gov/products/78 (Site07_final_adj_5mpp_surf.tif) |
| 3 | Malapert massif (representative point) | -85.98865 | 2.07335 | representative | terrain_20m | https://pgda.gsfc.nasa.gov/products/78 (Site23_final_adj_5mpp_surf.tif) |
| 4 | IM-2 / Mons Mouton (touchdown) | -84.7906 | 29.1957 | touchdown | terrain_20m | https://lroc.im-ldi.com/images/1408 |
| 5 | Apollo 11 (lunar module) | 0.67416 | 23.47314 | touchdown | geometric | https://nssdc.gsfc.nasa.gov/planetary/lunar/lunar_sites.html |
| 6 | Apollo 15 (lunar module) | 26.13239 | 3.6333 | touchdown | geometric | https://nssdc.gsfc.nasa.gov/planetary/lunar/lunar_sites.html |
| 7 | Apollo 17 (lunar module) | 20.1911 | 30.7723 | touchdown | geometric | https://nssdc.gsfc.nasa.gov/planetary/lunar/lunar_sites.html |
| 8 | Chang'e-4 (far side) | -45.457 | 177.589 | touchdown | geometric | https://www.lroc.asu.edu/posts/1087 |
| 9 | Blue Ghost Mission 1 (Mare Crisium) | 18.56 | 61.81 | target | geometric | https://www.lroc.im-ldi.com/images/1400 |
| 10 | IM-1 Odysseus | -80.13 | 1.44 | touchdown | geometric | https://www.nasa.gov/missions/lro/nasas-lro-images-intuitive-machines-odysseus-lander/ |

## Tile-derived points

These three come from the 5 m PGDA tiles by fixed rules (`pipeline/site_pick.py`); the rules were written before the Site07 and Site23 tiles were opened.

| Site | Tile | Tile bytes | Rule | Surface elevation (m) | Smoothed (m) | Distance to tile edge (m) |
|---|---|---|---|---|---|---|
| Shackleton rim (representative point) | Site04 | 40,980,806 | rim | 1737.7 | 1735.8 | not recorded for the rim rule |
| Peak near Shackleton (representative point) | Site07 | 40,980,808 | summit | 1648.5 | 1647.9 | 7918 |
| Malapert massif (representative point) | Site23 | 70,586,804 | summit | 5172.8 | 5172.5 | 5598 |

- **Peak near Shackleton (representative point)**: the tile's highest smoothed cell is 1647.9 m; the chosen cell is 1647.9 m and sits 7918 m from the nearest tile edge.
- **Malapert massif (representative point)**: the tile's highest smoothed cell is 5172.5 m; the chosen cell is 5172.5 m and sits 5598 m from the nearest tile edge.

## What this does not claim

- The three tile-derived points are representative points inside named regions, not official landing points. Highest ground says nothing about slopes or hazards.
- That tile Site04, Site07 and Site23 are Shackleton rim, Peak near Shackleton and Malapert massif comes from `docs/Part02_Sites.md`; it has not been checked against NASA's site list (unverified).
- Blue Ghost Mission 1 is the pre-landing target, not the touchdown point. No touchdown coordinates were found.
- Landing dates are filled only where a source page stated one; Apollo dates are left empty and belong to T5.5. Chang'e-4 and IM-2 have dates without a time of day.
- `horizon_files` lists the small, medium and large file names the contract expects. Only the medium files will exist after T1.6; the others arrive with T5.8.
- The longitude of a point a few kilometres from the pole is very sensitive to position; use the coordinates together with their latitude.
