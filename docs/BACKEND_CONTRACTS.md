# Backend service contracts for missing capabilities

Conventions for all services: times are UTC (ISO 8601) or epoch ms; angles in degrees; lengths in metres; selenographic latitude positive north, longitude positive east (mean Earth / polar axis frame); distances measured from the lunar surface point. Every response carries `source`, `method`, `referenceTimeUtc`, `assumptions[]`, and `uncertainty` where known. Errors: `{ error: { code, message } }` with codes `OUT_OF_COVERAGE`, `NO_DATA`, `INVALID_INPUT`, `UNAVAILABLE`. The frontend treats any error as "tier = geometric" and says so. Mock implementations must set `"mock": true` and the UI shows `MockBadge`.

Existing today: custom-point horizon (`backend/main.py`, consumed by `data/backendClient.ts`). The rest below is **not built**.

## 1. Terrain slope and elevation
- In: `{ latDeg, lonDegEast, radiusM }`
- Out: `{ elevationM, slopeDeg, aspectDeg, gridResolutionM, lowResolutionWarning }`
- Data: LOLA DEM (PDS) at 20 m or finer near the poles. Validation: compare to published site elevations.
- Status: DATA_REQUIRED.

## 2. Solar incidence angle
- In: `{ latDeg, lonDegEast, timeUtc, surfaceNormal: { tiltDeg, azimuthDeg } | "local" }`
- Out: `{ sunElevationDeg, sunAzimuthDeg, incidenceDeg, belowHorizon }`
- Needs slope (service 1) for `"local"`. Not a power value.
- Status: DATA_REQUIRED.

## 3. Solar energy estimate
- In: service 2 inputs plus `{ panelAreaM2, efficiency, degradation }` all supplied by the user.
- Out: `{ energyWhEstimate, assumptions[] }`. Refuse if any parameter is missing: return `INVALID_INPUT`, never a default.
- Status: SCIENTIFIC_VALIDATION_REQUIRED.

## 4. Communication link
- In: `{ site, window, antennaPattern, txPowerW, groundStation, dataRate }`
- Out: `{ windows: [{ startUtc, endUtc, marginDb }] }`
- Geometric line of sight already exists; link margin requires a link-budget model and station schedules.
- Status: NOT_AVAILABLE.

## 5. Scenario evaluation and comparison (server side)
- In: `{ scenarios: [{ siteId | coords, startUtc, durationDays, landerClass }] }` (>= 3)
- Out: per-scenario metrics and intervals identical in shape to `MetricsResult` (CONTRACTS section 6), plus `differences[]` stated only from computed values.
- Frontend computes this today; a server version is optional for scale.
- Status: PARTIALLY_IMPLEMENTED.

## 6. Mission and site database
- In: filters `{ kind: historical | planned | proposed | user }`
- Out: sites with `name, latDeg, lonDegEast, elevationM, region, mission, kind, provenance[]`. Never label a proposed target as an actual landing.
- Status: PARTIALLY_IMPLEMENTED (`data/sites.json`).

## Validation requirements
Ephemeris and visibility results are checked against JPL Horizons spot values (see `docs/VALIDATION.md`). Terrain results need LOLA cross-checks before the UI may call them validated.
