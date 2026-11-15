# Mission questionnaire: what to ask and why

Questions come from how real landing-site studies decide. Each row says whether CeyNova can score the answer today. Anything it cannot score is recorded and shown as "not checked", never faked.

## What the sources say
- Site selection is multi-criteria: slope, sunlight, Earth visibility, science value (permanently shadowed regions, geology). [Artemis III multi-criteria study](https://arxiv.org/html/2406.19863v1), [NASA lunar site selection](https://ntrs.nasa.gov/api/citations/20230016267/downloads/Lunar%20Site%20Selection.pdf).
- NASA's 13 Artemis III regions were judged on terrain slope, ease of communication with Earth and lighting, and chosen to allow several launch windows. Sunlight need was driven by surface stay (about 6.5 days of continuous sunlight). Quoted slope limits: 8 degrees (Starship HLS) and 10 degrees (another assessment). [NASA candidate regions, via Khaleej Times](https://www.khaleejtimes.com/world/americas/us-nasa-identifies-candidate-regions-for-landing-next-astronauts-on-moon), [Universe Today](https://universetoday.com/157270/here-is-where-astronauts-might-land-on-the-moon).
- Sites are picked after the launch date is fixed, because date sets the lighting. Illumination and communication patterns together define possible landing dates and the surface timeline. [ESA lander study abstract](https://meetingorganizer.copernicus.org/EPSC2012/EPSC2012-88.pdf).
- Polar sites: good light, limited Earth visibility. Equatorial near-side sites: strong Earth contact, poorer polar lighting. Relays widen the options. [Artemis III study](https://arxiv.org/html/2406.19863v1).
- Most current CLPS landers are solar powered and designed for one lunar day; the night is about 354 hours; surviving it needs batteries, heaters or radioisotope heat. Night survival depends on both sunlight and direct-to-Earth availability. [NASA night-survival slides](https://ntrs.nasa.gov/api/citations/20220018215/downloads/Overnight%20Power%20and%20Thermal%20Solutions%20for%20Small%20Landers%20final2.pdf), [NASA CLPS slides](https://ntrs.nasa.gov/api/citations/20220018194/downloads/CLPS-StN-20221206-somervill.pdf).

## How the questions are asked now
The questionnaire lives inside the Mission Planner (Plan tab), not on a separate form.

| Where | Question or control | Why | Scored today |
|---|---|---|---|
| Step 1, About the mission | Robotic or crewed; main goal | Context; resource goals need shadowed-crater data | No (listed as not checked) |
| Step 1 | Region; include sites with no terrain data; what matters more (Sun, Earth, balance); steepest slope | Filters and ties; slope is a core safety factor | Region, terrain filter, tie-break: yes. Slope: no (no data) |
| Step 1, Spacecraft limits | Preset; min Sun above terrain horizon %; max longest darkness h; min line of sight to Earth % | The limits every site is judged against (user assumptions) | Yes |
| Step 2 | Target site; earliest touchdown date; duration 3/7/14/28 d; solar mast; Direct-to-Earth or relay | Trade-offs and the 365-day launch search | Site, date, duration, comms: yes. Mast: recorded only (horizon files assume a 2 m lander) |
| Step 3 | Window to load; time zone; copy brief | Surface schedule | Yes |

## Ranking and outcomes (assumptions shown on screen)
1. Outcome per site or date: Confirmed (every limit met on the cautious reading), Possible (only on the optimistic reading), Fail.
2. Sites inside an outcome group are ordered by a weighted share: Sun above terrain horizon / line of sight to Earth / both. Sun first 60/10/30, Earth first 10/60/30, balanced 35/30/35.
3. Launch windows: contiguous Confirmed start days; the day with the most cautious slack represents each run; runs are ranked by slack, then length; the slip buffer is the number of further Confirmed days after it.
4. The 365-day strip checks Sun above terrain horizon and darkness; line of sight to Earth is checked for the top windows. Possible there means only the optimistic Sun share meets the limit.
5. All results are geometric. They are not a power figure, a radio link or a landing-safety assessment.
