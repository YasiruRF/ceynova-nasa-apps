# Site catalogue (T1.4)

Generated 2026-11-15T09:28:24Z by `python -m pipeline.sites.build`. Do not edit by hand; rerun the script. Output: `data/sites.json`.

**Every site has `verified: false`.** It becomes true only after P1 independently checks the coordinates against the source URL (`docs/PHASES.md` T1.4). The table below is the checklist for that.

| # | Site | Latitude | East longitude | Kind | Tier | Source to check against |
|---|---|---|---|---|---|---|
| 1 | Shackleton rim (representative point) | -89.77978 | -156.36202 | representative | terrain_20m | https://pgda.gsfc.nasa.gov/products/78 (Site04_final_adj_5mpp_surf.tif) |
| 2 | Peak near Shackleton (representative point) | -88.80778 | 123.74391 | representative | terrain_20m | https://pgda.gsfc.nasa.gov/products/78 (Site07_final_adj_5mpp_surf.tif) |
| 3 | Malapert massif (representative point) | -85.98865 | 2.07335 | representative | terrain_20m | https://pgda.gsfc.nasa.gov/products/78 (Site23_final_adj_5mpp_surf.tif) |
| 4 | IM-2 / Mons Mouton (touchdown) | -84.7906 | 29.1957 | touchdown | terrain_20m | https://lroc.im-ldi.com/images/1408 |
| 5 | Apollo 11 (lunar module) | 0.67416 | 23.47314 | touchdown | terrain_60m | https://nssdc.gsfc.nasa.gov/planetary/lunar/lunar_sites.html |
| 6 | Apollo 15 (lunar module) | 26.13239 | 3.6333 | touchdown | terrain_60m | https://nssdc.gsfc.nasa.gov/planetary/lunar/lunar_sites.html |
| 7 | Apollo 17 (lunar module) | 20.1911 | 30.7723 | touchdown | terrain_60m | https://nssdc.gsfc.nasa.gov/planetary/lunar/lunar_sites.html |
| 8 | Chang'e-4 (far side) | -45.457 | 177.589 | touchdown | terrain_60m | https://www.lroc.asu.edu/posts/1087 |
| 9 | Blue Ghost Mission 1 (Mare Crisium) | 18.562 | 61.81 | touchdown | terrain_60m | https://nssdc.gsfc.nasa.gov/planetary/lunar/lunar_artifact_impacts.html |
| 10 | IM-1 Odysseus | -80.13 | 1.44 | touchdown | terrain_60m | https://www.nasa.gov/missions/lro/nasas-lro-images-intuitive-machines-odysseus-lander/ |
| 11 | Haworth (Artemis III candidate site HW01) | -86.7682 | -20.514 | representative | terrain_20m | https://doi.org/10.5281/zenodo.17084058 |
| 12 | Mons Mouton Plateau (Artemis III candidate site MMP01) | -85.1114 | 26.7102 | representative | terrain_20m | https://doi.org/10.5281/zenodo.17084058 |
| 13 | Nobile Rim 1 (Artemis III candidate site NR101) | -85.295 | 36.9168 | representative | terrain_20m | https://doi.org/10.5281/zenodo.17084058 |
| 14 | Nobile Rim 2 (Artemis III candidate site NR201) | -84.0539 | 56.4813 | representative | terrain_20m | https://doi.org/10.5281/zenodo.17084058 |
| 15 | de Gerlache Rim 2 (Artemis III candidate site dGR201) | -88.3891 | -68.8647 | representative | terrain_20m | https://doi.org/10.5281/zenodo.17084058 |
| 16 | Slater Plain (Artemis III candidate site SP01) | -87.4783 | 124.521 | representative | terrain_20m | https://doi.org/10.5281/zenodo.17084058 |
| 17 | Peak near Cabeus B (Artemis III candidate site PCB01) | -83.7633 | -69.9829 | representative | terrain_60m | https://doi.org/10.5281/zenodo.17084058 |
| 18 | Tycho crater (Constellation region) | -42.99 | -11.2 | representative | terrain_60m | https://pds.mcp.nasa.gov/data/store/img/lunar_reconnaissance_orbiter/pds4/lroc/lro-l-lroc-5-rdr/LROLRC_2001/EXTRAS/SHAPEFILE/CX_TARGETS/CX_TARGETS_180.DBF |
| 19 | Copernicus (Constellation region) | 9.85 | -20.01 | representative | terrain_60m | https://pds.mcp.nasa.gov/data/store/img/lunar_reconnaissance_orbiter/pds4/lroc/lro-l-lroc-5-rdr/LROLRC_2001/EXTRAS/SHAPEFILE/CX_TARGETS/CX_TARGETS_180.DBF |
| 20 | Aristarchus 1 (Constellation region) | 24.56 | -48.95 | representative | terrain_60m | https://pds.mcp.nasa.gov/data/store/img/lunar_reconnaissance_orbiter/pds4/lroc/lro-l-lroc-5-rdr/LROLRC_2001/EXTRAS/SHAPEFILE/CX_TARGETS/CX_TARGETS_180.DBF |
| 21 | Marius Hills (Constellation region) | 13.58 | -55.8 | representative | terrain_60m | https://pds.mcp.nasa.gov/data/store/img/lunar_reconnaissance_orbiter/pds4/lroc/lro-l-lroc-5-rdr/LROLRC_2001/EXTRAS/SHAPEFILE/CX_TARGETS/CX_TARGETS_180.DBF |
| 22 | Reiner Gamma (Constellation region) | 7.53 | -58.56 | representative | terrain_60m | https://pds.mcp.nasa.gov/data/store/img/lunar_reconnaissance_orbiter/pds4/lroc/lro-l-lroc-5-rdr/LROLRC_2001/EXTRAS/SHAPEFILE/CX_TARGETS/CX_TARGETS_180.DBF |
| 23 | Gruithuisen domes (Constellation region) | 36.03 | -40.14 | representative | terrain_60m | https://pds.mcp.nasa.gov/data/store/img/lunar_reconnaissance_orbiter/pds4/lroc/lro-l-lroc-5-rdr/LROLRC_2001/EXTRAS/SHAPEFILE/CX_TARGETS/CX_TARGETS_180.DBF |
| 24 | Alphonsus crater (Constellation region) | -12.56 | -2.16 | representative | terrain_60m | https://pds.mcp.nasa.gov/data/store/img/lunar_reconnaissance_orbiter/pds4/lroc/lro-l-lroc-5-rdr/LROLRC_2001/EXTRAS/SHAPEFILE/CX_TARGETS/CX_TARGETS_180.DBF |
| 25 | Mare Crisium (Constellation region) | 10.68 | 58.84 | representative | terrain_60m | https://pds.mcp.nasa.gov/data/store/img/lunar_reconnaissance_orbiter/pds4/lroc/lro-l-lroc-5-rdr/LROLRC_2001/EXTRAS/SHAPEFILE/CX_TARGETS/CX_TARGETS_180.DBF |
| 26 | Orientale 1 (Constellation region, western limb) | -26.2 | -95.38 | representative | terrain_60m | https://pds.mcp.nasa.gov/data/store/img/lunar_reconnaissance_orbiter/pds4/lroc/lro-l-lroc-5-rdr/LROLRC_2001/EXTRAS/SHAPEFILE/CX_TARGETS/CX_TARGETS_180.DBF |
| 27 | Tsiolkovsky crater (Constellation region, far side) | -19.35 | 128.51 | representative | terrain_60m | https://pds.mcp.nasa.gov/data/store/img/lunar_reconnaissance_orbiter/pds4/lroc/lro-l-lroc-5-rdr/LROLRC_2001/EXTRAS/SHAPEFILE/CX_TARGETS/CX_TARGETS_180.DBF |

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
- Blue Ghost Mission 1 now uses the NSSDC touchdown position (LRO-imaged), not the pre-landing target (T5.11).
- Artemis III candidate sites (Wueller et al. 2026) and Constellation regions (2009) are representative points: one site per region by a fixed rule, not NASA landing points. Their source coordinates are in the IAU Moon 2000 system and are taken as MOON_ME without conversion (unverified).
- Landing dates are filled only where a source page stated one; Apollo dates are left empty and belong to T5.5. Chang'e-4 and IM-2 have dates without a time of day.
- `horizon_files` lists the small, medium and large file names for every terrain-aware site (`terrain_20m` and `terrain_60m`).
- The longitude of a point a few kilometres from the pole is very sensitive to position; use the coordinates together with their latitude.
