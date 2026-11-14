# Ephemeris check (T1.3)

Generated 2026-11-14T07:32:26Z by `python -m pipeline.ephemeris.check`. Do not edit by hand; rerun the script.

**Gate: PASSED.** Worst elevation error from interpolation between samples, over every year, check site and body: **2.57e-06 degrees** (gate 0.01 degrees). Step: **1800 s**.

What was compared, against direct SPICE `spkpos(body, et, 'MOON_ME', 'LT+S', 'MOON')`:

1. The stored float32 samples, at the sample times.
2. The browser's Catmull-Rom interpolation (CONTRACTS section 2) at the middle of every interval (offset 0.5), and at offsets 0.25 and 0.75 for every 5th interval. 270,050 interval evaluations in all.

Errors are in **elevation**, the quantity the contract names, for the Sun and the Earth at these sites. Coordinates are those already written in `docs/Part02_Sites.md`; `data/sites.json` (T1.4) does not exist yet, and Chang'e-4 is left out because its coordinates are unverified.

| Check site | Latitude | East longitude | Source |
|---|---|---|---|
| Apollo 11 | 0.67416 | 23.47314 | NSSDC, Part02 |
| Apollo 15 | 26.13239 | 3.6333 | NSSDC, Part02 |
| Apollo 17 | 20.1911 | 30.7723 | NSSDC, Part02 |
| IM-1 Odysseus | -80.13 | 1.44 | LROC/NASA touchdown, Part02 |
| IM-2 target | -84.78 | 29.13 | LROC target, Part02 |
| Blue Ghost 1 target | 18.56 | 61.81 | LROC target, Part02 |
| Site04 rim point | -89.77978 | -156.36202 | T1.2, pipeline/reports/first_result.md |

## Files

| Year | Samples | Bytes | Stored vs SPICE at samples: Sun direction (deg) | Earth direction (deg) | Worst interpolation error, elevation (deg) |
|---|---|---|---|---|---|
| 2024 | 17,573 | 492,428 | 2.6e-06 | 1.5e-06 | 2.53e-06 |
| 2025 | 17,525 | 491,084 | 2.6e-06 | 1.5e-06 | 2.48e-06 |
| 2026 | 17,525 | 491,084 | 2.7e-06 | 1.5e-06 | 2.57e-06 |
| 2027 | 17,525 | 491,084 | 2.6e-06 | 1.7e-06 | 2.53e-06 |
| 2028 | 17,573 | 492,428 | 2.7e-06 | 1.7e-06 | 2.51e-06 |
| 2029 | 17,525 | 491,084 | 2.7e-06 | 1.5e-06 | 2.41e-06 |
| 2030 | 17,525 | 491,084 | 2.6e-06 | 1.5e-06 | 2.33e-06 |
| 2031 | 17,525 | 491,084 | 2.6e-06 | 1.5e-06 | 2.43e-06 |
| 2032 | 17,573 | 492,428 | 2.6e-06 | 1.5e-06 | 2.36e-06 |
| 2033 | 17,525 | 491,084 | 2.6e-06 | 1.5e-06 | 2.47e-06 |
| 2034 | 17,525 | 491,084 | 2.7e-06 | 1.7e-06 | 2.45e-06 |

Total for 11 files: 5,405,956 bytes (5.4 MB).

## Worst interpolation error by site (elevation, degrees, over all years)

| Site | Sun | Earth |
|---|---|---|
| Apollo 11 | 2.57e-06 | 6.98e-07 |
| Apollo 15 | 2.18e-06 | 7.26e-07 |
| Apollo 17 | 2.41e-06 | 7.97e-07 |
| IM-1 Odysseus | 3.85e-07 | 6.51e-07 |
| IM-2 target | 2.56e-07 | 6.59e-07 |
| Blue Ghost 1 target | 2.43e-06 | 7.29e-07 |
| Site04 rim point | 1.12e-07 | 6.47e-07 |

## Notes

- The Sun unit vector is re-normalised after interpolation, as the contract requires. Distances and Earth vectors are interpolated directly.
- Elevations here use the site frame of `CONTRACTS` section 1 with a flat horizon; no terrain is involved.
- This tests interpolation inside each file. Interpolation across a year boundary uses the two padding samples each file carries, and is exercised by the golden fixture and by T2.1.
