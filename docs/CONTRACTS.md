# CONTRACTS — interfaces every module must follow

These are the shared formats and conventions. Modules are written in parallel (often by AI agents), so **do not change a contract without the owner's approval**. If a task needs a change, stop, write the proposed change in the task's pull request description, and ask the owner.

| Contract | Owner |
|---|---|
| §1 Conventions and geometry, §2 Ephemeris file, §3 Sites, §4 Horizon (file and algorithm), §5 Backend API | P3 |
| §6 TypeScript core types and module interfaces, §7 Clock store, §9 Permalinks | P2 |
| §8 Shader and scene contract | P4 |
| §10 Metric definitions (margins, vocabulary) | P1 |

Specs behind these contracts: `Part03`, `Part04`, `Part05`, `Part06`, `Part07`, `Part08`, `Part10`.

## 1. Conventions and geometry

- **Time:** UTC everywhere. In code use integer **milliseconds since the Unix epoch** (`tMs`). Never mix in local time. Display labels are UTC unless the user turns on a labelled Sri Lanka (UTC+5:30) toggle.
- **Angles:** degrees in data files and the TypeScript API. Shader uniforms state their own unit.
- **Latitude:** planetocentric degrees, south negative. **Longitude:** east-positive, −180..180.
- **Azimuth:** degrees clockwise from local north (north 0, east 90, south 180, west 270), range 0..360.
- **Elevation:** degrees above the local horizontal plane.
- **Frame `MOON_ME`:** right-handed, origin at the Moon's centre. +Z is the mean polar axis (north), +X points through latitude 0, longitude 0 (toward the mean Earth direction), +Y points through longitude +90° (east). All vectors in files are in this frame.
- **Moon radius** `R = 1737.4 km` (sphere). "Up" is radial. Ground elevation is metres relative to this sphere. The recorded LOLA vertical-reference evidence and its limits are in `Part03_Fidelity_and_Horizon.md`; verify a DEM's datum before treating its heights as compatible.
- **Distances:** kilometres in data, metres only for observer height and horizon heights where stated.

### Site frame (planetocentric latitude φ, east longitude λ)

```
up    = ( cosφ·cosλ,  cosφ·sinλ,  sinφ)
east  = (−sinλ,       cosλ,       0    )
north = (−sinφ·cosλ, −sinφ·sinλ,  cosφ )
r_site = (R + h/1000) · up        // h = total observer altitude above the reference sphere, metres
```

`skyOf(..., heightM)` keeps this total-altitude meaning. For terrain, `heightM = groundElevationM + observerHeightM`: ground elevation may be negative; observer height is nonnegative height above local ground. Both must be finite numbers (never boolean, null or a numeric string), and their sum must be finite. Use the ground elevation, coordinates and observer height of the **same horizon calculation**. A height change requires a matching newly selected or generated horizon; changing geometry alone is invalid.

Geometric fallback explicitly assumes ground elevation zero relative to the sphere. Geometry receives the selected observer height above that assumed baseline; the horizon stays flat and the result stays labelled **geometric**. This assumption never repairs missing terrain metadata. T1.9's separately declared zero-total-altitude validation convention is unchanged.

### Topocentric direction to a body

```
v      = r_body − r_site                  // km, MOON_ME
x_e    = v·east ; x_n = v·north ; x_u = v·up
az     = atan2(x_e, x_n) mod 360°         // clockwise from north
el     = asin( x_u / |v| )
angrad = asin( bodyRadiusKm / |v| )       // angular radius
```

- **Sun:** `r_body = sunDistKm · sunUnit`. Radius 695700 km (from `pck00011.tpc`, confirmed in T1.1; see `pipeline/reports/kernel_check.md`).
- **Earth:** `r_body` is the Earth vector from file. Radius for the disk: 6371 km (mean radius, an assumption — label it).
- **Parallax matters for Earth:** up to about 0.26°. Always subtract `r_site`.

### Visibility rule (upper limb, three states)

```
clearance = el + angrad − H(az)           // degrees; H = horizon elevation, 0 for geometric sites
clear     : clearance >  +margin
blocked   : clearance <  −margin
marginal  : otherwise
```

- `H(az)` is linearly interpolated between horizon samples, wrapping at 360°.
- `margin` (degrees): 0.25 for 20 m terrain, 0.4 for 60 m terrain (T5.11), 0.5 for 80 m terrain, 0.05 for geometric. These are starting guesses to be tuned (Part 6).

### Fraction of a body's disk above the horizon

```
d = (el − H(az)) / angrad      // d ≥ 1 → 1 ; d ≤ −1 → 0
f = (1/π) · ( acos(−d) + d · sqrt(1 − d²) )
```

(Treats the horizon as a straight line across the disk. Checks: d=0 → 0.5, d=1 → 1, d=−1 → 0.)

## 2. Ephemeris file `ephemeris/<year>.bin`

One file per calendar year, little-endian.

```
bytes 0..3        uint32  headerLen  (length N of the JSON below, padded with spaces so that 4+N is a multiple of 4)
bytes 4..4+N      UTF-8 JSON header (see below)
then              Float32 array, shape [count][7]
```

Per-sample fields, in this order:

| # | Field | Unit |
|---|---|---|
| 0–2 | `sun_ux, sun_uy, sun_uz` | unit vector, Moon-centre to Sun, MOON_ME |
| 3 | `sun_dist_km` | km |
| 4–6 | `earth_x_km, earth_y_km, earth_z_km` | km, Moon-centre to Earth, MOON_ME |

Header JSON keys: `format` (1), `year`, `frame` ("MOON_ME"), `step_s` (1800), `start_utc` (ISO 8601), `count`, `fields` (names above), `aberration` ("LT+S"), `kernels` (file names), `generated_utc`.

**Window:** the file starts **two samples before** Jan 1 00:00 UTC of its year (Dec 31 23:00 UTC) and ends **two samples after** Jan 1 00:00 UTC of the next year (01:00 UTC). So `count = days_in_year·48 + 5`. This lets cubic interpolation work inside a single file.

**Sampling:** sample `i` is at `start_utc + i·1800 s`. For time `t`, use `i0 = floor((t − start)/1800 s)`, `u = fraction`, and Catmull-Rom (uniform) through samples `i0−1, i0, i0+1, i0+2` for each channel. Re-normalise the Sun unit vector after interpolation.

**SPICE settings:** observer = Moon centre (301), frame `MOON_ME`, aberration correction `LT+S`. Call `spkezr(body, et, 'MOON_ME', 'LT+S', 'MOON')` directly. **Verified (T1.2):** SPICE then applies the `MOON_ME` orientation at the observer's time `et`, and the result matches Horizons to 0.000021 degrees at one Site04 rim point at two times (`pipeline/reports/first_result.md`). Rotating a J2000 vector with the orientation at the light-time-corrected epoch instead is wrong by up to 0.075 degrees for the Sun.

**Quality gate:** interpolation error against direct SPICE must be below about 0.01° in elevation for every curated site over the full range. If not, use 600 s steps (`step_s` = 600) and update `count`.

## 3. `sites.json`

An array. Each entry:

```json
{
  "id": "shackleton_rim",
  "name": "Shackleton rim (representative point)",
  "mission": null,
  "category": "artemis_region | apollo | clps | national | candidate | custom",
  "lat_deg": 0.0,
  "lon_deg_east": 0.0,
  "coord_kind": "touchdown | target | representative | tile_centre",
  "coord_source": "URL or citation",
  "coord_note": "plain-language note",
  "tier": "terrain_20m | terrain_60m | geometric",
  "frame": "MOON_ME",
  "horizon_files": { "small": "horizon/x_small.json", "medium": "horizon/x_medium.json", "large": "horizon/x_large.json" },
  "date_landed_utc": null,
  "verified": false
}
```

- `verified` is false until two people have checked `lat/lon` against `coord_source`.
- Terrain-aware sites have `horizon_files`; geometric sites have `null`.
- `candidate` (T5.11): a candidate landing region from a published list (NASA Constellation Program Regions of Interest), not a mission.
- `terrain_60m` (T5.11): the horizon comes from a per-site 60 m patch, `data/dem/patches/<site>.tif` (not committed), built by `pipeline/horizon/patches.py` from SLDEM2015 (55°S–55°N) or the LOLA 60°S DEM `LDEM_60S_60MPP_ADJ` (polar sites whose 150 km rays leave the 80°S DEMs). The horizon file's `dem.product` names the source and `dem.resolution_m` its cell size (59.2 m or 60 m); the app maps a resolution above 20 m and at most 60 m to `terrain_60m`.
- The curated set is in `Part02_Sites.md`.

## 4. Horizon file `horizon/<site>_<class>.json`, and the algorithm

```json
{
  "format": 2,
  "site_id": "shackleton_rim",
  "lander_class": "medium",
  "ground_elevation_m": 1500.0,
  "observer_height_m": 2.0,
  "lat_deg": 0.0,
  "lon_deg_east": 0.0,
  "az_step_deg": 0.5,
  "az_zero": "north",
  "az_direction": "clockwise",
  "n": 720,
  "elevation_deg": [0.0],
  "valid": [1],
  "max_range_km": 150,
  "partial": false,
  "dem": { "product": "LDEM_80S_20MPP_ADJ", "resolution_m": 20, "frame": "MOON_ME", "retrieved_utc": "..." },
  "method": "great-circle ray march, curvature included",
  "generated_utc": "..."
}
```

- **Horizon format 2** requires `ground_elevation_m`, the engine's bilinearly sampled ground elevation relative to the 1737.4 km sphere, without rounding its available precision. `observer_height_m` is height above that ground. Both are finite numeric values; negative ground elevation is valid, negative observer height is invalid. The height values in this example are hypothetical, not site measurements. Geometry uses their sum and this profile's `lat_deg` / `lon_deg_east`.
- Format 1 lacks the required ground metadata and is **terrain data unavailable** to current consumers. Do not infer zero from an absent field. Regenerate using the original, datum-compatible DEM and the existing sampling/height parameters; never insert guessed heights. Original generated profiles remain legacy evidence until migrated. See `Observer_Height_Integration.md` for the migration inventory.
- `elevation_deg[i]` is the horizon elevation at azimuth `i · 0.5°`. `valid[i]` is 0 where a ray leaves the DEM before `max_range_km` (the **DEM-edge rule**, `Part03`); such a profile has `partial = true`. Never fill invalid azimuths with 0. At an invalid azimuth `elevation_deg[i]` is the largest angle found before the ray left the DEM, a **lower bound** on the true horizon. It is still a normal number, so no consumer ever receives NaN or `null` (JavaScript turns `null` into 0 in a numeric array, which would be exactly the flat horizon this rule forbids). `valid[i] = 0` is the only signal that the number is unreliable: consumers must treat that azimuth as **unknown**, never as clear, and must not use the number as the horizon. A site for which any azimuth has no sample at all (the ray left the DEM before its first step) gets no horizon file, and the backend returns `outside_dem` (section 5).

### Algorithm (per azimuth `θ`)

1. Observer: DEM height at the site `z_site` (metres), plus observer height, `z0 = z_site + h`.
2. For ground distances `d` from about one DEM pixel out to `max_range_km`, with step `max(dem_resolution, 0.002·d)`:
   - `δ = d / R` (R in metres). Destination point on the sphere:
     ```
     φ2 = asin( sinφ1·cosδ + cosφ1·sinδ·cosθ )
     λ2 = λ1 + atan2( sinθ·sinδ·cosφ1 , cosδ − sinφ1·sinφ2 )
     ```
   - Project `(φ2, λ2)` into the DEM grid with the GeoTIFF's own CRS (use `rasterio` and `pyproj`; do not hand-code the projection). Bilinear sample the height `z`. If outside the DEM, stop this ray and mark it invalid.
   - Elevation angle of that point from the observer, exact spherical form:
     ```
     θc = d / R
     α  = atan2( (R+z)·cosθc − (R+z0) , (R+z)·sinθc )
     ```
3. `H(θ) = max α` over the ray.

Cross-check for the projection: south polar stereographic with true scale at the pole has `ρ = 2R·tan((90° + φ)/2)`, `x = ρ·sinλ`, `y = ρ·cosλ`, and linear scale `k = 2/(1 + sin|φ|)`. Use only as a test of the CRS, not as the implementation.

### Tests the horizon engine must pass
- Flat DEM → `H = 0`, apart from the small negative curvature effect at large distance (never positive).
- One isolated peak of known height and distance → the exact angle from the formula above, at the correct azimuth. Repeat at several longitudes (this catches a rotation error).
- A uniform slope.
- A site near the DEM edge → `valid = 0` for the rays that leave it.

## 5. Backend API (custom terrain-aware points)

`GET /horizon?lat=<deg>&lon=<deg east>&height_m=<m>&max_range_km=150&az_step_deg=0.5`

- Returns horizon **format 2**, the same JSON as §4 including `ground_elevation_m` and `observer_height_m`, plus `"resolution_m"` of the DEM actually used (default: the 80 m product). Request `height_m` is finite, nonnegative height above local ground. Both response heights come through the shared profile serializer, and geometry uses their sum at the response coordinates.
- `GET /health` returns `{"status":"ok","dem":"<product>"}`.
- Errors return JSON `{"error":"<code>","detail":"..."}`:
  - `outside_dem` (latitude north of −80° or otherwise outside the DEM), HTTP 422
  - `bad_parameters`, HTTP 400
  - `busy`, HTTP 503
- CORS: allow only the deployed frontend origin and `localhost` for development (`ALLOWED_ORIGINS`).
- Cache identical requests (LRU, keyed on horizon schema version **2**, rounded lat/lon to 1e-4°, height and range). Expire any old-schema entries; clients reject legacy replies even when fetched from a cache. The same response coordinates must be used for geometry if coordinates were rounded for computation.
- The DEM is read in windows and never loaded whole. Use the file's overviews for distant rays.
- The frontend treats any non-200 reply or a timeout as "terrain data unavailable" and shows a geometric result labelled as such.

## 6. TypeScript core types and modules (`web/src/core/`)

```ts
export type BodyName = 'sun' | 'earth';
export type VisState = 'clear' | 'marginal' | 'blocked';
export type Tier = 'terrain_20m' | 'terrain_60m' | 'terrain_80m' | 'geometric';
export type LanderClass = 'small' | 'medium' | 'large';

export interface Site { id: string; name: string; latDeg: number; lonDegEast: number;
  tier: Tier; category: string; coordKind: string; coordSource: string; coordNote: string; verified: boolean; }

export interface HorizonProfile { siteId: string; landerClass: LanderClass;
  latDeg: number; lonDegEast: number; groundElevationM: number; observerHeightM: number;
  azStepDeg: number; n: number; elevationDeg: Float32Array; valid: Uint8Array;
  partial: boolean; resolutionM: number | null; }  // null resolution = geometric (flat)

export interface EphemerisSample { sunUnit: [number, number, number]; sunDistKm: number;
  earthKm: [number, number, number]; }

export interface Sky { azDeg: number; elDeg: number; angRadDeg: number; distKm: number; }

export interface Interval { startMs: number; endMs: number; state: VisState;
  startsBeforeWindow: boolean; endsAfterWindow: boolean;
  startBoundary?: 'window' | 'transition' | 'data_gap';
  endBoundary?: 'window' | 'transition' | 'data_gap'; }

export interface CoverageRange { startMs: number; endMs: number; }
export interface DataGap extends CoverageRange { reason: 'terrain_gap' | 'ephemeris_gap'; }
export interface IntervalsResult { intervals: Interval[]; gaps: DataGap[]; }
export interface VisibilityContext {
  site: Pick<Site, 'id' | 'latDeg' | 'lonDegEast'>;
  sampleAt(tMs: number): EphemerisSample | null;
  coverageRanges: CoverageRange[];
  observerHeightM: number;
}

export interface Scenario { siteId: string; startMs: number; durationMs: number; landerClass: LanderClass; }
```

Module functions (all pure, no DOM, unit-tested):

| Module | Function |
|---|---|
| `core/ephemeris.ts` | `parseEphemeris(buf: ArrayBuffer)`, `sampleAt(tMs): EphemerisSample` (Catmull-Rom, §2) |
| `core/geometry.ts` | `siteFrame(latDeg, lonDeg)`, `skyOf(body, sample, site, heightM): Sky` (§1) |
| `core/observer.ts` | `resolveObserverAltitudeM(site, horizon, observerHeightM): number` validates matched coordinates/site/height and returns ground plus observer height; `createGeometricHorizon(site, landerClass, observerHeightM)` explicitly assumes zero ground and returns a flat profile with `resolutionM: null` |
| `core/visibility.ts` | `clearance(sky, horizon, azDeg): number \| null`, `visState(clearance, margin): VisState \| null`, `diskFraction(elDeg, hDeg, angRadDeg)`, `intervals(body, scenario, horizon, margin, context): IntervalsResult`, `intervalsFromSky(startMs, endMs, skyAt, horizon, margin, coverageRanges?): IntervalsResult` |
| `core/metrics.ts` | `metrics(sun: IntervalsResult, earth: IntervalsResult, window: CoverageRange): MetricsResult`, `clipIntervals(intervals, startMs, endMs)`, `bothIntervals(sun, earth)` |
| `core/events.ts` | `eventsFromIntervals(result, fromMs, searchEndMs, marginDeg): NextEventsResult`, `nextEvents(body, fromMs, searchEndMs, deps): NextEventsResult`, `eventFinder(lists, marginDeg): NextEventFinder` |
| `core/scoring.ts` | `constraintChecks(constraints, result): ConstraintCheck[]`, `evaluate(profile, result): EvaluationResult`, `delayExplorer(sun: IntervalsResult, options: DelayExplorerOptions): DelayExplorerResult`, `EXAMPLE_PROFILES`, `EXAMPLE_CHALLENGES`, `starsFor` |
| `core/power.ts` | Part 10 formulas (optional) |

**T2.3 interface proposal:** the user explicitly requested the two-layer signatures and separate gaps above. Ownership remains P2 for §6 and P3 for geometry/profile conventions; no additional owner approval is claimed. Owner review is required before merging this proposal. Detailed boundary, coverage, worker and detection semantics are in `T2.3_Visibility_Intervals.md`.

**Root-finding:** bracket both margin thresholds with steps no greater than 10 minutes and refine to at most 1 second. Additional time/azimuth subdivision is required; equal endpoint classifications alone do not prove absence of events. Durations use roots, not counts. Invalid interpolation contributors produce terrain gaps. Ephemeris gaps take precedence where no sky is available. Intervals and gaps partition the requested half-open window without overlapping durations. Interval boundary fields distinguish data gaps from requested-window clipping; the optional fields preserve existing mock consumers, and the production engine always supplies them. Legacy `startsBeforeWindow` / `endsAfterWindow` flags indicate requested-edge clipping, not proof of continuation outside the computed window.

### T2.4 metrics, events, and T2.6 scoring contracts

```ts
export interface Interpretations<T> { cautious: T; optimistic: T; }
export type StateDurationsMs = Record<VisState, number>;
export type StatePairDurationsMs = Record<VisState, StateDurationsMs>;
export interface CoverageSummary {
  ranges: CoverageRange[];
  knownMs: number;
  missingMs: number;
  fraction: number;
}
export interface BodyMetricValues {
  visibleFraction: Interpretations<number>;
  longestVisibleMs: Interpretations<number>;
  longestOutageMs: Interpretations<number>;
  /** Named interpretations, NOT numerical lower/upper bounds. */
  outageCount: Interpretations<number>;
}
export interface CombinedMetricValues {
  bothVisibleFraction: Interpretations<number>;
  neitherVisibleFraction: Interpretations<number>;
  longestBothVisibleMs: Interpretations<number>;
  longestNeitherVisibleMs: Interpretations<number>;
}
export type FullWindowValues<T> =
  | { status: 'complete'; values: T }
  | { status: 'incomplete'; values: null };
export type BodyMetricsResult = FullWindowValues<BodyMetricValues> & {
  coverage: CoverageSummary;
  knownDurationsMs: StateDurationsMs;
};
export type CombinedMetricsResult = FullWindowValues<CombinedMetricValues> & {
  coverage: CoverageSummary;
  /** Sun rows, Earth columns, measured only on the intersection of known periods. */
  knownStatePairsMs: StatePairDurationsMs;
};
export interface MetricsResult {
  window: CoverageRange;
  windowMs: number;
  sun: BodyMetricsResult;
  earth: BodyMetricsResult;
  combined: CombinedMetricsResult;
}
export type VisibilityEventKind = 'rise' | 'set';
export interface EventRange {
  kind: VisibilityEventKind;
  earliestMs: number;
  latestMs: number;
}
export type EventAvailability =
  | { status: 'found'; event: EventRange }
  | { status: 'none'; event: null }
  | { status: 'incomplete'; event: null; reason: 'data_gap' | 'clipped_transition' | 'unresolved_transition' };
export interface NextEventsResult {
  fromMs: number;
  /** Absolute, exclusive observation endpoint, not a duration. */
  searchEndMs: number;
  coverage: CoverageSummary;
  rise: EventAvailability;
  set: EventAvailability;
}
```

- **Scoring (`core/scoring.ts`, `core/scoringTypes.ts`, `core/config.ts`):** `SCORING_LIMITS` sets `maxMissionDurationMs = 365 days`, `defaultCandidateStepMs = 1 day`, and `maxDelayCandidates = 10_000`. Equality passes (`>=` / `<=`); `ConstraintCheck` reports signed `headroom` for both interpretations. Any unavailable active constraint makes `evaluate()` return `{ status: 'incomplete', outcome: null }`, even if another constraint fails. `delayExplorer` takes a half-open `candidateStarts` range and validates `sun` coverage through the final candidate mission's end. Example presets (`EXAMPLE_PROFILES`, `EXAMPLE_CHALLENGES`) remain labelled as assumptions.

## 7. Clock store (`web/src/core/clock.ts`)

An external store, read with `useSyncExternalStore`. **Never** put per-frame time in React state.

```ts
interface ClockState { tMs: number; playing: boolean; speedSimSecPerRealSec: number;
  windowStartMs: number; windowEndMs: number; loop: boolean; }
getState(): ClockState;            // cheap, no allocation
subscribe(cb): () => void;         // React panels: throttled to about 10 Hz
subscribeFrame(cb): () => void;    // renderer: every animation frame, synchronous
setTime(tMs), play(), pause(), setSpeed(v), stepToNextEvent(body, kind)
```

Speed presets (simulated seconds per real second): 60, 600, 3600, 21600, 86400. Dragging the scrubber pauses playback.

### Clock event contract (`stepToNextEvent` / `setEventFinder`)

```ts
export type EventKind = VisibilityEventKind;
export type NextEventFinder = (
  body: BodyName, kind: EventKind, fromMs: number, limitMs: number
) => EventAvailability;
export type StepResult =
  | { status: 'moved'; tMs: number; event: EventRange }
  | Extract<EventAvailability, { status: 'none' | 'incomplete' }>
  | { status: 'unavailable' };
```

1. Guard `tMs >= windowEndMs` first: return `{ status: 'none', event: null }` without calling the finder.
2. An absent/unready provider returns `{ status: 'unavailable' }`, distinct from missing scientific coverage (`{ status: 'incomplete', event: null, reason }`). Never map `incomplete` to `null` or `none`.
3. For `found`, jump to `earliestMs` for `set` and `latestMs` for `rise`. Require finite endpoints, matching `kind`, and `fromMs < earliestMs <= latestMs < limitMs`; malformed provider results throw.
4. A `moved` result retains the full `EventRange`.

## 8. Shader and scene contract

- **World frame = `MOON_ME`.** The Moon sphere is fixed in the world; the Sun and Earth move around it. Libration therefore appears automatically through Earth's position.
- **Units:** in the Moon-scale scene, 1 world unit = 1 Moon radius (1737.4 km). The system-scale scene is not to scale. Its constants live in `web/src/gl/scales.ts`, are shown in the UI, and are labelled "not to scale".
- **Colour pipeline:** work in linear light, apply ACES tone mapping in the final pass, output sRGB. HUD text is in the DOM, not the canvas.
- **Per-frame uniforms (set from the clock store each frame):**

| Uniform | Type | Meaning |
|---|---|---|
| `uSunDir` | `vec3` | unit vector Moon→Sun, MOON_ME |
| `uEarthPosKm` | `vec3` | Moon→Earth, km, MOON_ME |
| `uSunAngRad`, `uEarthAngRad` | `float` | topocentric angular radii in radians (site view) |
| `uSiteUp`, `uSiteEast`, `uSiteNorth` | `vec3` | site frame in MOON_ME (§1) |
| `uMarginDeg` | `float` | current margin |
| `uExag` | `float` | disc size exaggeration; 1 means true scale |
| `uResolution` | `vec2` | drawing buffer size in pixels |
| `uTimeS` | `float` | seconds for ambient animation only (not data) |

- **Renderer-internal uniforms:** camera, body placement, texture samplers and post-processing settings are not clock data and are not part of the table above. They are listed in `web/src/gl/uniforms.ts` (`INTERNAL_UNIFORMS`), and a test fails if a shader declares a uniform that is in neither list. Body positions reach the shaders relative to the camera, subtracted in double precision on the CPU.
- **Horizon texture:** `RG16F`, 720×1, `LINEAR` filtering, `REPEAT` wrap in S. **R** = horizon elevation in degrees, **G** = valid (1 or 0). Texel `i` is centred at azimuth `i·0.5°`, so `u = (az_deg / 0.5 + 0.5) / 720`. Where `G` is 0, draw a hatched "no data" band, never a flat horizon.
- **Site camera:** first person at the site, up = `uSiteUp`, azimuth 0 = north, 90 = east (consistent with §1).
- **Extension fallbacks:** if render-to-float is unavailable, bloom falls back to `RGBA8` at half resolution. If WebGL2 is unavailable, show a notice and use the 2D views only.
- **Performance rules:** device pixel ratio capped (start at 2), dynamic resolution scaling, render only when something changed, pause when the tab is hidden.
- **The renderer never computes visibility.** It draws what the core modules computed. Shadows and lighting are illustrative; the numbers are the truth.

## 9. Permalinks

Query parameters, URL-encoded:

```
?a=<siteId>,<startUtc>,<durationDays>,<landerClass>&b=<same>&mode=planner|game&t=<tMs>
```

For custom points use `siteId = custom:<lat>:<lon>`. `b` is optional. Unknown parameters are ignored.

## 10. Metrics and vocabulary

- Metric list and edge cases: `Part06_Metrics.md`. Margin values live in one config file `web/src/core/config.ts` so they can be tuned without code changes.
- Fixed wording: "Sun above terrain horizon", "line of sight to Earth", "Both Sun and Earth visible". Never "sunlit", "power available", or "communication".
- Every number carries a source tag: **NASA data**, **derived**, or **assumption** (`Part07`).

### Missing-data & metric interpretation rules

- Sun, Earth and combined completeness are evaluated independently. Combined known coverage is the temporal intersection of known Sun and Earth periods.
- Gaps remain unknown: report full-window coverage and known classification durations; with any gap in a section, its full-window `values` is `null` (`status: 'incomplete'`). Never replace unavailable metrics with zero, divide by known time instead of the requested duration, or count gaps as blocked/marginal.
- Cautious visibility means `clear`; optimistic means `clear` or `marginal`. Outage is its complement on complete coverage. Both-visible means both `clear` (cautious) or neither `blocked` (optimistic). Neither-visible means neither `clear` (cautious) or both `blocked` (optimistic).
- Count an outage already underway at window start as one observed run within the window.
- Outage counts are named `cautious`/`optimistic` interpretations, not ordered lower/upper bounds: runs can merge or split across `marginal` bands.
