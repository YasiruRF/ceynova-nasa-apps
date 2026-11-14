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

**Real profile migration is pending.** The original 20 m DEM is unavailable at
both `data/dem/LDEM_80S_20MPP_ADJ.TIF` and the recorded P3 storage location
`C:/CeyNovaData/dem/LDEM_80S_20MPP_ADJ.TIF` on this machine. No DEM was downloaded.
These four files remain unchanged format-1 evidence and are unavailable as
production terrain profiles until regenerated:

- `data/horizon/shackleton_rim_medium.json`
- `data/horizon/peak_near_shackleton_medium.json`
- `data/horizon/malapert_massif_medium.json`
- `data/horizon/im2_mons_mouton_medium.json`

With the original, datum-compatible DEM available, run from the repository root:

```text
python -m pipeline.horizon.generate --classes medium
python -m pipeline.horizon.files_check
python -m pipeline.horizon.plot
```

Generation repeats the original computation and exports its own site sample;
do not insert prose heights from `sites.json`, substitute a 5 m tile/80 m DEM,
or fabricate small/large lander heights. Only the existing medium-class 2 m
assumption is generated. The tests verify preservation of arrays when the
real regeneration inputs are available; that check skips without the DEM.
The previous generated report/plot remain historical evidence until rerun.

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

This supports the recorded convention, but the actual source file and its
metadata cannot be re-inspected here. Product-specific vertical-reference and
real-profile validation remain pending with migration. Do not use another DEM
with an incompatible/unknown vertical datum merely because its CRS is spherical.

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
not recover terrain data. The worker scaffold transports `HorizonProfile`, but
its interval function is still disconnected until T2.3; its geometric test
fixture now uses the explicit constructor. There is no production visibility
implementation calling geometry yet, so these are tested integration primitives,
not a completed T2.3 UI or visibility engine. The backend remains `/health` only; shared serialization
and the future response contract are ready, but live API verification awaits T1.7.
