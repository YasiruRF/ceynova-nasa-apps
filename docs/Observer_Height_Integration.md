# Observer-height integration supporting T2.3

The horizon and celestial geometry must describe one observer:

```text
total observer altitude above the 1737.4 km sphere
  = ground elevation from the horizon calculation
  + selected observer height above that ground
```

Both components must be finite numbers. Ground may be negative; observer height
must be nonnegative. Hypothetical examples: 1500 + 2 = 1502 m, and
−1500 + 2 = −1498 m. These are arithmetic examples, not NASA measurements.

This correction implements the user's authorized scope across the existing P1,
P2 and P3 areas. The ownership table in CONTRACTS is unchanged; no review or
approval by another team member is implied.

## Format and migration

Only horizon JSON advances to **format 2**. The serializer exports
`HorizonResult.site_height_m` as `ground_elevation_m`, preserving its precision.
`observer_height_m` still means height above local ground. The coordinates and
both heights come from the same ray march. Horizon arrays, validity masks,
partial handling and provenance retain their meanings. The ephemeris binary
format, `sites.json`, existing golden inputs and T1.9's special zero-total-altitude
validation assumption are unchanged.

Pipeline readers and the browser data boundary reject legacy or malformed
profiles. They do not add zero for missing terrain metadata. No runtime browser
horizon cache, service worker, or backend horizon cache exists in this checkout.
Cached legacy JSON is rejected by the same parser; future T1.7 API caches must
use the format-2 namespace/key described in CONTRACTS §5.

**Real profile migration: done (2026-11-14, P3).** The four medium-class profiles were
regenerated on P3's machine from the original 20 m DEM and are now format 2:

- `data/horizon/shackleton_rim_medium.json`
- `data/horizon/peak_near_shackleton_medium.json`
- `data/horizon/malapert_massif_medium.json`
- `data/horizon/im2_mons_mouton_medium.json`

Commands, run from the repository root:

```text
python -m pipeline.horizon.generate --classes medium
python -m pipeline.horizon.migration_check
python -m pipeline.horizon.files_check
python -m pipeline.horizon.plot
```

This was a full regeneration with the unchanged engine, coordinates, 2 m medium
observer height (an assumption until T1.8), 0.5° azimuth step and 150 km range.
`pipeline/horizon/migration_check.py` compares each file with its format-1 original
read from git at commit `1a80f9f` and writes `pipeline/reports/horizon_format2_migration.md`
(migration provenance, kept apart from the original T1.6 history). Result: **clean**.
Every file validates as format 2, `elevation_deg` and `valid` are identical to the
originals, site, class, coordinates, observer height, grid, range, DEM product and
resolution are unchanged, and each `ground_elevation_m` equals a fresh bilinear
`site_height()` sample. The rerun `files_check` report shows the same horizon
numbers as before; only file sizes grew by 43 bytes. The plot is unchanged.

| Site | Ground elevation (m) | Observer height above ground (m) | Total altitude above 1737.4 km (m) |
|---|---|---|---|
| Shackleton rim | 1737.3455529669652 | 2.0 | 1739.3455529669652 |
| Peak near Shackleton | 1648.5206960078876 | 2.0 | 1650.5206960078876 |
| Malapert massif | 5172.995543781567 | 2.0 | 5174.995543781567 |
| IM-2 Mons Mouton | 5321.905530307855 | 2.0 | 5323.905530307855 |

Size of the effect (derived, one-off check, not a repo script): using 2 m instead of
the total altitude in geometry changes the Sun's elevation by at most 0.000002° and
Earth's by at most 0.00086° (parallax) at these sites, sampled every 6 hours over
2024–2034. That is far below the 0.25° terrain margin. The correction matters for
consistency, not because it moves visibility times noticeably.

Generation repeats the original computation and exports its own site sample;
do not insert prose heights from `sites.json`, substitute a 5 m tile/80 m DEM,
or fabricate small/large lander heights. Only the existing medium-class 2 m
assumption is generated.

## Vertical reference evidence and its limits

Reviewed 2026-11-14:

- [PGDA product 90](https://pgda.gsfc.nasa.gov/products/90) identifies the actual
  `LDEM_80S_20MPP_ADJ.TIF` product as surface height in metres, in MOON_ME DE421.
  Its page does not explicitly state the vertical reference radius.
- [PGDA product 69](https://pgda.gsfc.nasa.gov/products/69) explicitly references
  its polar elevation maps to a 1737.4 km sphere.
- [PGDA product 95](https://pgda.gsfc.nasa.gov/products/95) states the same
  reference radius as typical LOLA PDS gridded products. That product uses
  MOON_PA; it is supporting vertical-datum evidence, not a replacement terrain
  source or a frame change for CeyNova.
- The existing T1.5 record in Part03 and `pipeline/horizon/dem.py` documents a
  1737.4 km file CRS and supporting literature. A horizontal CRS alone does not
  establish the raster band's vertical datum.

The source file was re-inspected on P3's machine during the migration (rasterio):
`LDEM_80S_20MPP_ADJ.TIF`, 2,696,082,051 bytes (the size recorded at download in
`data/README.md`, and checked by the generator), 30400 × 30400 float32 cells of 20 m,
one band, scale 1, offset 0, units unset, no-data NaN, values −7296.8 to 7027.2 m,
CRS "Moon (2015) - Sphere / Ocentric / South Polar" on a 1,737,400 m sphere. Its GMT
history reads `gmt grdmath ldem_80s_final_adj_20mpp_surf.grd 1000.0 MUL`, so a
kilometre grid was converted to metres. The band carries **no vertical-datum tag**,
so the 1737.4 km reference still rests on products 69 and 95, the CRS and the T1.5
cross-check (the engine's rim sample, 1737.35 m, matches T1.5's 1737.3 m), not on a
sentence about product 90. Do not use another DEM with an incompatible/unknown
vertical datum merely because its CRS is spherical.

## Production-altitude validation (P1, supplementary T1.9)

Run `python -m pipeline.validation.production_height_compare` from the repository
root. The separate `pipeline/validation/production_height_table.md` records all
80 comparisons at the original two UTC timestamps, with ten separately named
`t19_production_medium_*` raw replies. Add `--offline` to replay without requests.
T1.9's zero-altitude code, historical report, golden inputs and old replies stay
unchanged; its default still means zero total altitude above the sphere.

The additional comparison requires the four validated format-2 profiles, matches
their site/class/coordinates, and adds ground plus observer height without rounding
the stored profile. Apollo 11 explicitly assumes zero ground plus the medium 2 m
observer, for a total of 2 m; this is not a measured ground or mast height.

The existing client serializes longitude/latitude to eight decimal degrees and
altitude to six decimal kilometres. SPICE uses the exact serialized coordinates
and altitude; the report records the full-precision totals, effective inputs,
rounding differences and the effect of rounding on SPICE geometry. The maximum
altitude rounding in this run is below 0.0005 m. Application geometry still uses
full-precision profile values and is separately compared with direct SPICE in
`web/src/core/observer.production.test.ts` at both timestamps.

All 80 quantities completed; the largest elevation difference is approximately
0.00002094 degrees, below the established 0.05-degree investigation threshold.
The largest range residual is about 0.173087 km and remains unexplained, with no
invented acceptance threshold or tuning. COMPLETE denotes comparison coverage and
the angular check, not validation of DEM truth or closure of every residual.
See `pipeline/validation/production_height_checks.md` for final checks and limits.


## Browser data boundary and the P1 calling pattern

`web/src/data/horizon.ts` parses decoded JSON; it performs no network calls.
It maps both height fields, preserves their JavaScript number precision, checks
format, provenance, sample masks and selection, and returns either a profile or
`{ ok: false, reason: 'terrain_data_unavailable', detail }`.

For T2.3, after choosing the profile that matches the site, class and selected
height, use:

```ts
const loaded = parseHorizonProfile(json, {
  site, landerClass: scenario.landerClass, observerHeightM,
});
if (!loaded.ok) {
  // The future caller handles data-unavailable or explicitly chooses geometric fallback.
  return loaded;
}
const horizon = loaded.profile;
const altitudeM = resolveObserverAltitudeM(site, horizon, observerHeightM);
const sky = skyOf(body, sample, site, altitudeM);
```

Imports: `parseHorizonProfile` from `src/data/horizon`,
`resolveObserverAltitudeM` / `createGeometricHorizon` from `src/core/observer`,
and `skyOf` from `src/core/geometry` (use paths relative to the eventual caller).
The helper rejects mismatched site IDs, coordinates or selected observer height.
Changing height must select or generate a matching horizon, rather than mutate
profile metadata or change only the geometry argument.

Explicit fallback is a separate choice:

```ts
const horizon = createGeometricHorizon(site, scenario.landerClass, observerHeightM);
const altitudeM = resolveObserverAltitudeM(site, horizon, observerHeightM);
const sky = skyOf(body, sample, site, altitudeM);
// horizon.resolutionM === null: retain the existing geometric fidelity label.
```

The fallback assumes ground elevation zero and a flat geometric horizon; it does
not recover terrain data. SiteView supplies the resolved total altitude to both
its geometry readouts and `SiteScene.setSite()`. Loading a skyline must preserve
that total: `setHorizon()` uploads horizon data without replacing the camera's
altitude with the ground-relative mast height. A setter regression test covers
positive/negative ground and a switch back to geometric mode.

T2.3 now binds this calling pattern in `core/visibility.ts`: the public function
validates the selected observer, resolves altitude once, and delegates to a pure
sky-callback interval extractor. The worker builds its own sampler/context and
returns intervals plus separate terrain/ephemeris gaps, retaining available
portions of partially covered windows. See `T2.3_Visibility_Intervals.md` for the
proposed interfaces, owner-review status, endpoint rules and finite-probe limits.
Metrics/events and unrelated mock UI remain separate work. The backend remains
`/health` only; live API verification awaits T1.7.
