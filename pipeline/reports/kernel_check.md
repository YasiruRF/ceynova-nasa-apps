# Kernel check (T1.1)

Generated 2026-11-14T05:50:02Z by `python -m pipeline.kernel_check` (SPICE toolkit CSPICE_N0067, spiceypy 8.4.0).
Do not edit by hand; rerun the script. Kernel set: `pipeline/meta.tm`. Frame: `MOON_ME`.

**Result: PASS**

## 1. Coverage (the answer T1.1 asks for)

**Usable time range (intersection of every kernel): 1849-12-25T23:59:19 UTC to 2150-01-21T23:58:51 UTC.**

| Kernel and object | Coverage (UTC) |
|---|---|
| `de440s.bsp`, Sun | 1849-12-25T23:59:19 to 2150-01-21T23:58:51 |
| `de440s.bsp`, Moon | 1849-12-25T23:59:19 to 2150-01-21T23:58:51 |
| `de440s.bsp`, Earth | 1849-12-25T23:59:19 to 2150-01-21T23:58:51 |
| `moon_pa_de440_200625.bpc`, frame id 31008 (lunar orientation) | 1549-12-30T23:59:19 to 2650-01-24T23:58:51 |

- The project range starts at 1969-07-01T00:00:00 UTC (`Part05`). Covered: **yes**.
- The limit comes from `de440s.bsp`. The lunar orientation kernel reaches further on both sides.
- UTC before 1972 is not defined by leap seconds, so SPICE's conversion there is approximate by a few seconds (`Part05`). The coverage start in 1849 is affected; the 1969 start is affected only at the level `Part05` already states.

## 2. MOON_ME check

- `MOON_ME` resolves to frame id **31001** (`MOON_PA` is 31000).
- The Moon's body-fixed frame (from `moon_assoc_me.tf`) is **MOON_ME** (id 31001). Expected `MOON_ME`: **yes**.
- `MOON_ME` to `J2000` rotation at 5 epochs across the range: largest orthonormality error 4.4e-16, largest determinant error 6.7e-16. Both must be below 1e-12.

## 3. Do Sun and Earth positions compute across the range?

`spkezr`, target from the Moon's centre, frame `MOON_ME`, aberration `LT+S`. Distances must be plausible (Earth 350,000 to 410,000 km, Sun 1.46e8 to 1.53e8 km).

| UTC | Earth distance (km) | Earth light time (s) | Sun distance (km) | Plausible |
|---|---|---|---|---|
| 1849-12-26T23:59:19 | 363,138 | 1.211 | 147,389,854 | yes |
| 1969-07-01T00:00:00 | 357,980 | 1.194 | 152,431,872 | yes |
| 2000-01-08T23:58:56 | 400,081 | 1.335 | 146,749,071 | yes |
| 2026-11-14T12:00:00 | 405,275 | 1.352 | 147,798,093 | yes |
| 2150-01-20T23:58:51 | 401,254 | 1.338 | 147,163,493 | yes |

This shows the calls work. It does **not** settle how `LT+S` behaves in a rotating frame. That is open and is task T1.2.

## 4. Body radii from `pck00011.tpc`

- Sun: [695700.0, 695700.0, 695700.0] km. Moon: [1737.4, 1737.4, 1737.4] km. Earth: [6378.1366, 6378.1366, 6356.7519] km (equatorial, equatorial, polar).

> **Difference from the contract.** `docs/CONTRACTS.md` section 1 uses a Sun radius of 696,000 km and says to confirm it against `pck00011.tpc`. The kernel says **695,700 km**, a difference of 300 km (0.04 percent). That changes the Sun's angular radius by about 0.0001 degrees at 1 AU, far below the margins. This report does not change the contract; the section 1 owner decides (CONTRIBUTING section 7).

- Moon radius 1737.4 km matches the contract's 1737.4 km sphere: **yes**.
- The contract's Earth radius of 6371 km (mean) is an assumption for drawing the disk; the kernel gives the equatorial and polar radii above.

## 5. Kernel files

| File | Expected bytes | Actual bytes | Match |
|---|---|---|---|
| `de440s.bsp` | 32,726,016 | 32,726,016 | yes |
| `moon_pa_de440_200625.bpc` | 12,863,488 | 12,863,488 | yes |
| `moon_de440_250416.tf` | 19,478 | 19,478 | yes |
| `moon_assoc_me.tf` | 8,468 | 8,468 | yes |
| `naif0012.tls` | 5,257 | 5,257 | yes |
| `pck00011.tpc` | 131,226 | 131,226 | yes |

## 6. de440s versus de440

`de440.bsp` (114 MB) is not downloaded, so the two were **not compared**. The `de440s` substitution in `Prerequisites.md` therefore stays **unverified**. Downloading `de440.bsp` is a separate decision because of its size.
