# Part 10 — Illustrative solar input model

Status: decided by the team lead. The panel is optional, lives in Planner mode, is off by default, and is **not** part of the game scoring (Part 8).

## Purpose

Show why the Sun's low elevation at the south pole matters for solar generation, and how panel orientation changes the answer. It is an educational and comparative aid, not a mission power forecast.

## Model

Panel power = irradiance × area × efficiency × cos(incidence) × visibility. Nothing Earth-specific is used: no air mass, no Earth temperature models, no seasonal declination formula.

- **Irradiance:** base value scaled by the inverse square of the real Sun distance. The Sun's distance is already in the ephemeris, so this costs nothing and gives about ±7% variation over a year.
- **Base value:** about 1361 W/m² at 1 AU. NASA's science pages give 1361 W/m² (SORCE) and 1361.6 ± 0.3 W/m² for the 2019 solar minimum (TSIS-1). Total solar irradiance varies with solar activity, so the app states which value it uses and cites the source. Source pages: https://earth.gsfc.nasa.gov/climate/projects/solar-irradiance/science and https://earth.gsfc.nasa.gov/climate/missions/tsis-1.
- **Area and efficiency:** user inputs. Default 1 m² (results read "per square metre") and an assumed 20% efficiency, labelled illustrative. The lander class (Part 3) can set a default panel area; those areas are examples until sourced from real lander specifications, and the "per square metre" view always remains available.

### Orientation presets

| Preset | cos(incidence) |
|---|---|
| Horizontal panel | sin(Sun elevation) |
| Vertical, fixed azimuth (user-set) | cos(elevation) × cos(azimuth difference) |
| Vertical, azimuth-tracking | cos(elevation) |
| Ideal two-axis tracking (upper bound) | 1 |

Check: at 2° elevation, 1 m², 20% efficiency, 1360 W/m², a horizontal panel gives about 9.5 W and a Sun-pointed panel about 272 W, matching the example in `archive/Project_Objective.md`.

### Visibility
The same three-state logic as everything else (Part 3, Part 6):
- **Cautious energy:** clear intervals only.
- **Optimistic energy:** clear plus marginal.
- Reported as a range.

### Output
"Illustrative solar energy input, Wh per m² of panel", over the chosen window.

### Optional battery line
Energy to cover the longest darkness = load × longest darkness. Built with the panel, shown below it, and labelled as ignoring depth of discharge, heating loads and thermal limits.

## Flags resolved

1. **Misreading as a mission forecast.** The panel carries a permanent, visible banner ("Illustrative solar input, not a mission power forecast") and a one-line list of what is ignored. It is never collapsed or tooltip-only. Fixed wording: never "power available" or "mission energy".
2. **Comparison clutter.** Power never appears in the comparison chips. It is shown only inside its own panel.
3. **Orientation presets are our choice, not the challenge's.** They are kept because they match the team's coursework (incidence angle, tilt, tracking). The panel states that they are illustrative geometry.
4. **Battery line misuse.** Kept, but secondary, labelled, and shown only after the user opens it.

## What is ignored (stated in the UI)

- Dust, degradation and temperature effects on efficiency.
- Light scattered from nearby terrain (potentially significant at a polar site).
- Panel self-shadowing and lander shadowing.
- The Sun's disk being partly blocked at the horizon.
- Spacecraft electrical losses, loads and thermal limits.

## Notes

- The sun-pointing and tracking presets assume the panel can be oriented as described; mechanical constraints are not modelled.
- Power is excluded from game scoring so the Part 6 rule (no metrics outside its list) still holds.
