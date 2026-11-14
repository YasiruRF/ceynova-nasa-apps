# Part 2 — Sites

Status: decided by the team lead on the basis of the research below. Items marked **Unverified** have not been confirmed against a primary source and must be checked before use.

## Decision: 10 curated pins, in three fidelity tiers

| Tier | Site | Terrain source |
|---|---|---|
| **Terrain-aware** | Shackleton rim (PGDA Site04) | 20 m LOLA 80°S product (5 m tile optional refinement) |
| | Peak near Shackleton (PGDA Site07) | 20 m LOLA 80°S product (5 m tile optional refinement) |
| | Malapert massif (PGDA Site23) | 20 m LOLA 80°S product (5 m tile optional refinement) |
| | IM-2 / Mons Mouton | 20 m LOLA 80°S product |
| **Geometric** (flat horizon, labelled as such) | Apollo 11 | none |
| | Apollo 15 | none |
| | Apollo 17 | none |
| | Chang'e-4 (far side) | none |
| | Blue Ghost Mission 1 (CLPS, Mare Crisium) | none |
| | IM-1 Odysseus (CLPS, Malapert A area) | none until a wider DEM is validated (see Part 3, DEM-edge rule) |

**Custom coordinates:** both geometric and terrain-aware (see Part 3). Terrain-aware applies inside the DEM's 80–90°S coverage and is computed on demand by a backend.

**Stretch only** (5 m tiles exist, each adds a validation job): Haworth, de Gerlache rim, Nobile rims.

**Cut:** Chandrayaan-3.

Every pin carries its tier as a visible label.

### Why these sites
- Shackleton rim and Peak near Shackleton are close neighbours, so the pair is the "small location change, large effect" demonstration.
- Malapert massif is widely cited as having a steady view of Earth. **Unverified.** Check against the Earth-visibility map in PGDA product 69.
- IM-2 is a real, recent mission and sits inside the 20 m product, so it is terrain-aware without a 5 m tile.
- Apollo 11, 15 and 17 are the education hook and are spread in latitude and longitude.
- Chang'e-4 is the "Earth never visible" case and a test for the engine. **Sourced in T1.4:** 45.457°S, 177.589°E, plus or minus 20 m, from LROC (https://www.lroc.asu.edu/posts/1087), landed 3 January 2019. `sites.json` keeps `verified` false until P1 checks it.
- Blue Ghost Mission 1 and IM-1 Odysseus close gap G4 (commercial and CLPS missions). Blue Ghost is an equatorial near-side site far from the centre of the disk, so Earth is probably low in its sky and sensitive to libration (**unverified**; check with the engine). IM-1 is a south-polar-region CLPS landing.

## Data sources found

| Source | Use | Notes |
|---|---|---|
| PGDA product 78 — High-Resolution LOLA Topography for Lunar South Pole Sites (https://pgda.gsfc.nasa.gov/products/78) | 5 m DEM tiles per named site | GeoTIFF, south polar stereographic X/Y in metres, MOON_ME frame of DE421. Download pattern, with the site name capitalised as `Site04`: `https://pgda.gsfc.nasa.gov/data/LOLA_5mpp/Site04/Site04_final_adj_5mpp_surf.tif` (an all-capitals `SITE04` returns an HTML error page of 3,789 bytes). Site04 tile verified in T1.2: 40,980,806 bytes, 3200 x 3200 pixels at 5 m, x from -9000 to 7000 m and y from -15000 to 1000 m, range requests supported. Other tiles' sizes and extents not yet checked. |
| PGDA product 90 — A New View of the Lunar South Pole from LOLA (https://pgda.gsfc.nasa.gov/products/90) | 20 m DEM for 80–90°S, and coarser versions | `LDEM_80S_20MPP_ADJ.TIF` is 2.6 GB (cloud-optimised GeoTIFF). 40 m and 80 m versions exist; their sizes were not recorded. Base URL `https://pgda.gsfc.nasa.gov/data/LOLA_20mpp/`. |
| PGDA product 69 — Lunar Polar Illumination (https://pgda.gsfc.nasa.gov/products/69) | Independent validation | Average illumination and Earth-visibility maps at 60, 120 and 240 m, averaged hourly over 18.6 years. These are long-run averages, not date-specific values. |
| NSSDC Apollo Landing Site Coordinates (https://nssdc.gsfc.nasa.gov/planetary/lunar/lunar_sites.html) | Apollo coordinates | Planetocentric Mean Earth/Polar Axis, DE421, LRO-derived (Wagner et al. 2017). Page last updated 2017-03-06. |
| LROC IM-2 Landing Region (https://www.lroc.asu.edu/images/1401) | IM-2 target | About 84.78°S, 29.13°E. Another source gives about 84.79°S, 29.20°E, so the sources differ slightly. The lander came down about 250 m from its target. **T1.4 read the post-landing LROC page** (https://lroc.im-ldi.com/images/1408): touchdown at 84.7906°S, 29.1957°E, with the lander on its side in a 20 m crater; `sites.json` uses this touchdown. It lies about 0.37 km from the 84.78°S, 29.13°E intended site (derived). The 250 m figure was not found on the LROC pages read. |

### CLPS coordinates (LROC and NASA sources, degrees)

| Mission | Latitude | Longitude | Notes |
|---|---|---|---|
| Blue Ghost Mission 1 | 18.56 | 61.81 | LROC **target** in eastern Mare Crisium. The final touchdown point was not confirmed in the sources found. |
| IM-1 Odysseus | −80.13 | 1.44 | NASA/LROC touchdown, about 1.5 km from the intended site, on a slope of about 12°. |

Sources: https://www.lroc.im-ldi.com/images/1400 and https://www.nasa.gov/missions/lro/nasas-lro-images-intuitive-machines-odysseus-lander/.

### Apollo coordinates (NSSDC, lunar module, degrees; negative = south / west as written on the page)

| Mission | Latitude | Longitude |
|---|---|---|
| Apollo 11 | 0.67416 | 23.47314 |
| Apollo 15 | 26.13239 | 3.63330 |
| Apollo 17 | 20.1911 | 30.7723 |

(Apollo 12, 14 and 16 are in the same table if the set grows.)

### Artemis III
Sources report the candidate list shrinking from 13 regions to 9 (October 2024). No source in the research gave coordinates for any region. Claims about 2026 status came from low-quality mirror sites and are unverified. The PGDA 5 m tiles are named after these regions, so hero-site coordinates are taken from the tile, not from the news articles.

## Rules for this part

1. **Frame consistency.** SPICE geometry must use the `MOON_ME` frame so site coordinates and DEM tiles agree. Which kernels provide this frame has not been confirmed.
2. **Hero-site coordinates are representative points** inside a named region, read from the DEM tile and labelled as such. They are not official landing points.
3. **Validation:** compare our long-run Earth-visibility and illumination fractions with PGDA product 69. Check Apollo Sun elevation against mission records (**unverified** that such records are easy to obtain).
4. **Tile extent is unknown.** Distant terrain may fall outside a 5 m tile and need the 20 m product for the far field.
5. **Each pin shows its source and tier** in the UI.
6. **The Moon view defaults to a neutral orientation**, not tilted toward the south pole.

## Open items

- The challenge page's Resources tab could not be read: the fetch tool and curl both failed on the site's TLS certificate. Someone must open the Resources tab and confirm at least one listed resource is actually used.
- Chang'e-4 coordinates: sourced in T1.4 (see above); waiting for P1's check.
- Blue Ghost Mission 1: replace the target coordinates with the touchdown point once published.
- IM-1 Odysseus: terrain-aware only after the 75°S 30 m DEM (`LDEM_75S_30MPP_ADJ.TIF`, listed on PGDA product 90; size and suitability **unverified**) is validated.
- 5 m tile sizes recorded so far (T1.2, T1.4): Site04 40,980,806 bytes, Site07 40,980,808 bytes, Site23 70,586,804 bytes. Sizes of the other tiles and of the coarser 20 m-family DEMs are still to be recorded.
- SPICE kernel set for `MOON_ME` to be confirmed.
