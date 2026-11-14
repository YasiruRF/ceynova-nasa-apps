# Part 3 — Fidelity tiers and the horizon method

Status: decided by the team lead. Items marked **Unverified** have not been confirmed and must be checked before use.

## Decisions

1. **Terrain source:** the 20 m LOLA 80–90°S DEM (`LDEM_80S_20MPP_ADJ.TIF`, 2.6 GB, cloud-optimised GeoTIFF) is the primary terrain source for all terrain-aware sites. The 5 m site tiles from PGDA product 78 are optional near-field refinement only.
2. **Disk convention:** Sun and Earth both count as visible when the **upper limb** is above the horizon. The UI label for Earth must say "any part of Earth above the horizon", not "communication possible". Fraction of disk visible is reported as an extra metric.
3. **Custom coordinates:** supported both as geometric (flat horizon) and terrain-aware. Terrain-aware custom points are computed on demand by a **small backend (Option A)**. The four curated terrain-aware sites are precomputed and never depend on the backend.
4. **Visibility is three-state:** clear, marginal, blocked. Totals are reported as ranges (clear only to clear plus marginal). Game scoring uses the cautious end. The margin size is decided in Part 6.

## Horizon method

For each terrain-aware site, compute a horizon profile `H(az)`: the maximum elevation angle of terrain along each azimuth, as seen from the observer.

- **Azimuth step:** 0.5° (720 rays). The Sun's disk is about 0.53° wide, so the step must not be coarser.
- **Observer height:** a labelled height **above local ground**, shown on the site card. Default about 2 m. **Unverified** that this is a representative lander height; it needs a source. Horizon format 2 also records the engine's ground elevation above the 1737.4 km sphere. Geometry receives their sum, using the same coordinates and selected height as the horizon. Selecting another height requires a matching profile. Negative ground elevations are valid; observer height is nonnegative; both are finite numbers.
- **Lander class:** a scenario parameter, not a site filter. Three presets (small, medium, large) set the default observer height (here) and panel area (Part 10). Heights and areas must be sourced from real lander specifications and are labelled "example" until then. Landing-safety and terrain-suitability filtering by lander size is out of scope (no lander data, and it would amount to a landing-safety analysis, which the project excludes).
  - Curated terrain-aware sites get a horizon profile computed offline **per lander class** (three small files each).
  - The backend takes observer height as a request parameter.
  - A taller observer can see over rims that a shorter one cannot, so the class changes results and must appear in the scenario label and in permalinks.
- **Curvature:** include lunar curvature, radius 1737.4 km. At 50 km range the surface drops about 720 m below the local tangent plane.
- **Projection:** the DEM is polar stereographic. Linear scale is k = 2 / (1 + sin|φ|), about 0.8% at 80°S (an earlier version of this document said 1.5%, which is the area distortion). Correct for it, or avoid it with the method below.
- **Implementation method (avoids both projection scale and grid convergence):** step along true great-circle bearings from the site (spherical destination-point formula, `CONTRACTS.md` §4) and project each point into the DEM grid using the GeoTIFF's own CRS. Distances are then true distances and azimuths are local-north azimuths by construction.
- **Local north:** grid north in a polar stereographic projection rotates with longitude. Azimuths must be rotated into local north before use, otherwise every horizon is rotated by the site's longitude.
- **Frame:** the DEM uses the MOON_ME frame of DE421. SPICE geometry must use the same frame. Which kernels provide it is **unverified**.
- **Output:** one small profile per site (720 values). The same profile drives the visibility calculation and the skyline silhouette in the 3D view, so the render and the numbers cannot disagree.

### Visibility states
- **Clear:** Sun/Earth upper limb comfortably above the horizon profile.
- **Marginal:** within a small angular margin of the horizon, so the result could go either way given DEM error, resolution and observer height.
- **Blocked:** comfortably below the horizon profile.

Marginal periods are shown in a distinct shade or hatching. Totals are ranges, for example "sunlit 62–68 h".

## Custom coordinates: backend (Option A)

- A small Python service reads a window of the DEM around the requested point and computes `H(az)` with the same method.
- **Hosting the DEM:** keep a copy on the server. Do not read it live from NASA's site on every request.
- **DEM-edge rule (added by the audit; measured in T1.5, `pipeline/reports/horizon_check.md`):** the 20 m and 80 m DEM files are squares, 304 km either side of the pole in map metres, and they hold data across the whole square, not only inside the 80°S circle. Along the four map axes the data ends at 80.0°S, but in other directions it continues further north: along the 29°E meridian to about 78.6°S and along the diagonals to the corners (about 75.9°S). The data beyond 80°S has the same character as the data inside (no missing cells; mean slope 6.3° just inside the circle and 6.8° just outside; no step in height), but its origin and quality are **unverified**. So the practical edge is the square: a horizon at 150 km is complete only for a site whose map coordinates satisfy max(|x|, |y|) of about 154 km or less. The engine finds this by itself: a ray that leaves the data is marked invalid, and nothing assumes a latitude.
  - IM-2 touchdown (84.7906°S, 29.1957°E) is complete at 150 km: all 720 rays are valid on the 80 m DEM. This replaces the earlier statement that its northernmost rays are affected.
  - IM-1 (80.13°S, 1.44°E) is about 4 km from the square's northern edge, so only 367 of 720 rays stay inside the 80 m DEM. It stays geometric until a wider DEM is validated.
  - A point at 80.5°S, 0°E (inside the circle, 15 km from its edge) keeps 383 of 720 rays.
- **Height reference (settled in T1.5):** DEM heights are metres above a sphere of radius 1737.4 km. PGDA product 69 describes the south polar elevation maps as "referenced to a 1737.4 km sphere"; product 95 gives the reference radius as 1737.4 km, "the same as used for the typical LOLA PDS gridded products"; Barker et al. (2021), the paper PGDA cites for products 78 and 90, describes surface height as elevation above the reference sphere; and the files' own CRS is a 1737.4 km sphere. The product 78 and 90 pages and the 5 m README say only "surface height Z (meters)", so for these two products the radius rests on the neighbouring products and the CRS, not on a sentence about them. Cross-check: at the T1.2 rim point the 20 m DEM reads 1737.3 m and the 5 m tile 1737.7 m.
  - Rule: where a ray leaves the DEM, mark that azimuth range "no data" and show the horizon as **partial**. Never fill the gap with a flat horizon silently. Prefer a wider DEM (the 75°S 30 m product, whose suitability is **unverified**) over truncating.
- **Coverage:** terrain-aware only inside the DEM's 80–90°S coverage, and complete only as described above. Outside it, custom points are geometric and labelled so. Coarser DEMs for 60–80°S exist in product 90; whether they suit this is **unverified**.
- **Fallback:** if terrain data is unavailable (including a legacy profile without ground metadata), the geometric model explicitly assumes zero ground elevation above the reference sphere and places the observer at the selected height above that baseline. Its horizon remains flat and its fidelity label remains geometric. The planned UI says "terrain data unavailable, showing geometric"; a missing terrain height is never silently replaced with zero.
- **Rejected alternatives:**
  - A precomputed grid of horizons: horizons change over a few hundred metres near crater rims, so interpolation would give wrong answers that look right.
  - Static pre-cut tiles with browser-side computation (Option B): no server risk, but much more engineering and a tile set that may be hundreds of MB (**unverified**). It remains the better long-term design if development continues after the event.
- **Cloud-optimised GeoTIFF range requests:** whether NASA's server supports them is **unverified**. This affects whether the backend can read windows remotely during development.

## Validation plan

- Compute long-run Sun illumination and Earth visibility for each terrain-aware site and compare with the 18.6-year averages in PGDA product 69. Exact agreement is not expected; resolution, the Sun-disk model and observer height all differ. Report the difference and explain it.
- Edge-case tests: always above, always below, crosses the horizon, missing samples.
- Check two timestamps per site against an independent calculation (JPL Horizons).

## Stated limits

- Line of sight is not a communication link, and a clear Sun is not delivered power.
- No Earthshine, dust, thermal effects or lander shadowing.
- DEM uncertainty is real; the marginal state exists because of it.
