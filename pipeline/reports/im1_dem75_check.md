# 75°S 30 m DEM for IM-1 (T5.8)

Generated 2026-11-15T03:14:01Z by `python -m pipeline.horizon.dem75_check`. Do not edit by hand.

IM-1 Odysseus (`im1_odysseus`): -80.13°, 1.44° E (touchdown, `https://www.nasa.gov/missions/lro/nasas-lro-images-intuitive-machines-odysseus-lander/`; verified=False).
75°S file: `https://pgda.gsfc.nasa.gov/data/LOLA_20mpp/LDEM_75S_30MPP_ADJ.TIF`, 2,802,850,273 bytes (server Content-Length), read remotely with GDAL /vsicurl/; not downloaded.

## 1. Metadata

| | 20 m (`LDEM_80S_20MPP_ADJ`) | 30 m (`LDEM_75S_30MPP_ADJ`) |
|---|---|---|
| size | `(30400, 30400)` | `(30496, 30496)` |
| res_m | `20.0` | `30.0` |
| bounds | `(-304000.0, -304000.0, 304000.0, 304000.0)` | `(-457440.0, -457440.0, 457440.0, 457440.0)` |
| sphere_m | `1737400` | `1737400` |
| scale | `1.0` | `1.0` |
| offset | `0.0` | `0.0` |
| nodata | `nan` | `nan` |
| units | `None` | `None` |
| history | `gmt grdmath ldem_80s_final_adj_20mpp_surf.grd 1000.0 MUL = test2.grd` | `gmt grdmath ldem_75s_final_adj_30mpp_surf.grd 1000.0 MUL = test.grd` |
| z_range | `{-7296.787109375,7027.2294921875}` | `{-7752.48779296875,7027.1259765625}` |
| overviews | `[2, 4, 8, 16, 32, 64]` | `[2, 4, 8, 16, 32, 64]` |
| blocks | `(512, 512)` | `(512, 512)` |

Same product family (same 1737.4 km sphere CRS, scale 1, offset 0, km grid × 1000): **yes**. Neither band carries a vertical-datum tag; the 30 m file inherits the same 1737.4 km reference argument as the 20 m one (Part03).

## 2. Ground heights around IM-1 (the 80°S seam region)

30 m minus 20 m, bilinear, on a 20 km square grid every 1 km centred on IM-1, where both have data: 315 points: mean +0.00 m, median |d| 0.11 m, max |d| 8.81 m.
At IM-1 itself: 20 m 2591.97 m, 30 m 2592.07 m above the 1737.4 km sphere.

## 3. Coverage of a 150 km horizon

Rays ending inside the file's extent at 150 km: 20 m 367/720, 30 m 720/720.
Complete rays from the horizon runs (data all the way to 150 km): 20 m 367/720, 30 m 720/720.

## 4. IM-1 horizon, 30 m against 20 m

Observer 2 m above ground (medium class, example value). On the 367 azimuths complete in both: 30 m minus 20 m horizon mean -0.027°, median |d| 0.016°, max |d| 0.157°.
Horizon range: 20 m (valid rays) 1.47 to 11.14°; 30 m -0.24 to 11.13°. Cells read: 20 m 8,645,484, 30 m 13,800,547.

## Conclusion

- IM-1 **stays geometric** in `sites.json` (T5.8 done-when). The contract has no 30 m tier (`terrain_20m`, `terrain_80m`, `geometric`), and the
  comparison above is a consistency check, not a validation against an independent source.
- What a terrain IM-1 would need: a contract change for a 30 m tier (owner P3, team approval), a local copy of the 2.8 GB file, and an independent
  check (for example PGDA product 69's Earth-visibility map at IM-1) before the badge says terrain-aware.
