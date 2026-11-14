# Part 5 — Time coverage and custom coordinates

Status: decided by the team lead. Items marked **Unverified** have not been confirmed.

## Time coverage

- **Range:** one continuous range from **1969-07-01 UTC** to the end of kernel coverage (**2150-01-21 UTC**, verified in T1.1: the intersection of the planetary and lunar orientation kernels, read with SPICE).
- **Delivery:** the ephemeris is split into one file per year and loaded on demand (see `Part04_Pipeline.md`). Hosting the whole set is about 89 MB (181 yearly files of about 491 KB; an estimate scaled from the file size measured in T1.3), with the 1969–1989 years adding about 10 MB. A user downloads only the years they view.
- **Outside the range:** the date control is disabled with a message. We never extrapolate.
- **Before 1972:** UTC was not defined by leap seconds, so SPICE's conversion is approximate by a few seconds. At about 0.5° of sky motion per hour this is well under 0.01°, but it is stated in the documentation.
- **After the present:** future leap seconds are unknown, so far-future UTC drifts by a few seconds. Also negligible, also stated.
- **Default date:** near the event date, not 1969. The mission-planning demo defaults to future dates.

### Apollo mode
Quick-jump to each Apollo landing date and view the landing site then: Apollo 11 (1969-07-20), Apollo 15 (1971-07-30), Apollo 17 (1972-12-11). **Unverified:** these dates are from memory; check them against mission records. Apollo mode also serves as a historical check on the engine.

### Other mission dates in range
IM-2 landed in March 2025. Chang'e-4 landed on 3 January 2019 (LROC, https://www.lroc.asu.edu/posts/1087; no time of day was read). These can be offered as quick-jumps once verified.

## Time display

- UTC is the default. A timezone label is always visible.
- A Sri Lanka time (UTC+5:30) toggle is available, always labelled, never mixed silently with UTC.

## Mission window

- A start time plus a duration.
- Presets: 7 days, 14 days, 29.5 days (one full lunar day-night cycle), and custom.
- Maximum window: one year. Computation runs in a worker so rendering stays smooth.

## Jump-to events

- Next sunrise, next sunset, next Earthrise, next Earthset, and "+1 lunar day".
- This is how the app answers "time remaining before sunset or Earthset".
- Event times come from root-finding on the interpolated curves, not from the sample grid.
- With three-state visibility, an event is a range (earliest to latest). The headline shows one value; the range is available on demand.
- If nothing changes within the search limit, the app says "no transition in the next N days" and never invents one.

## Custom coordinates

- Latitude and longitude in degrees, **east-positive, −180 to 180**. The convention is shown next to the input.
- Accept a pasted "−85.3, 31.2". Also accept clicking the 2D map or a point on the Moon.
- **Terrain-aware** only inside 80–90°S, because that is what the DEM covers. Elsewhere, including the north pole, the point is geometric. The tier badge always says which.
- **Pole edge case:** at exactly ±90° azimuth is undefined. Within about 0.05° of a pole, show a warning and use a documented reference meridian for azimuth.

## Mission slip control
"Delay by N days" operates on the same start and duration. Comparison details are in Part 8.

## Notes

- A year-long window means about 52,000 ten-minute samples per scenario. That is fast but should run in a worker.
- Sites near the pole make azimuth sensitive; the grid-to-local-north rotation from Part 3 matters most there.
