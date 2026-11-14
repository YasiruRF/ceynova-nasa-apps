# Part 6 — Metrics and definitions

Status: decided by the team lead. The margin values are a starting point and must be tuned against validation data.

## Live readouts (at the current clock time)

Shown prominently on the main screen, because the challenge asks for solar elevation to be displayed prominently.

- **Sun:** elevation, azimuth, and clearance above the terrain horizon at the Sun's azimuth.
- **Earth:** elevation, azimuth, and clearance above the terrain horizon at Earth's azimuth.
- Angular values are given to 0.1°, with the visibility state (clear, marginal or blocked) beside each.
- Elevation is measured from the local horizontal plane. Clearance is measured from the terrain horizon profile (or from zero for a geometric site).

## Per body (Sun and Earth), over the chosen window

- **Visible fraction**, reported as a range: clear only to clear plus marginal.
- **Longest continuous visibility.**
- **Longest outage:** darkness for the Sun, blackout for Earth.
- **Number of outages.**
- **Time remaining to the next change**, as an event range (see Part 5).
- **Fraction of the Earth disk visible** (see Part 3).

## Combined

- **Both visible:** Sun and Earth both clear, as a range.
- **Neither visible:** the worst case.
- **Longest "both" period** and **longest "neither" period.**

## How intervals are computed

- Each body has two thresholds on its clearance above the horizon profile: `+margin` and `−margin`.
- Above `+margin` is **clear**. Below `−margin` is **blocked**. Between them is **marginal**.
- Interval boundaries come from root-finding on the interpolated curves, and durations are added from those boundaries. Sample counting is not used.
- The range bounds for every metric come from the same intervals, so the totals stay self-consistent.

## Margin values (starting guess)

| Tier | Margin |
|---|---|
| Terrain-aware, 20 m DEM | 0.25° |
| Terrain-aware, 80 m DEM | 0.5° |
| Geometric (flat horizon) | 0.05° |

These come from DEM resolution over typical ridge distances (a 20 m pixel at 5 km subtends about 0.23°). The true uncertainty depends on the distance to the feature that sets the horizon, so a single number is a simplification. **Tune against PGDA product 69** and record the final values and their justification.

## Fixed vocabulary

- "Sun above terrain horizon", never "sunlit" or "power available".
- "Line of sight to Earth", never "communication".
- "Both Sun and Earth visible" for the overlap.

## Presentation rule

At the south pole the Sun's elevation varies over only a few degrees, so a margin of 0.25° produces sizeable marginal time and wide ranges. The UI leads with the cautious (lower) number and shows the range on demand. It does not put a ± on every figure.

## Edge cases

- A window that starts mid-event shows that interval as "started before window".
- "Always above" and "always below" each have their own message.
- An interval cut off at the window edge is flagged.

## Game scoring rule

Scoring (Part 8) uses the cautious end of each range. No metric may be added to the game that is not in this document.
