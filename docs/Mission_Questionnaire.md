# Mission questionnaire: what to ask and why

Questions come from how real landing-site studies decide. Each row says whether CeyNova can score the answer today. Anything it cannot score is recorded and shown as "not checked", never faked.

## What the sources say
- Site selection is multi-criteria: slope, sunlight, Earth visibility, science value (permanently shadowed regions, geology). [Artemis III multi-criteria study](https://arxiv.org/html/2406.19863v1), [NASA lunar site selection](https://ntrs.nasa.gov/api/citations/20230016267/downloads/Lunar%20Site%20Selection.pdf).
- NASA's 13 Artemis III regions were judged on terrain slope, ease of communication with Earth and lighting, and chosen to allow several launch windows. Sunlight need was driven by surface stay (about 6.5 days of continuous sunlight). Quoted slope limits: 8 degrees (Starship HLS) and 10 degrees (another assessment). [NASA candidate regions, via Khaleej Times](https://www.khaleejtimes.com/world/americas/us-nasa-identifies-candidate-regions-for-landing-next-astronauts-on-moon), [Universe Today](https://universetoday.com/157270/here-is-where-astronauts-might-land-on-the-moon).
- Sites are picked after the launch date is fixed, because date sets the lighting. Illumination and communication patterns together define possible landing dates and the surface timeline. [ESA lander study abstract](https://meetingorganizer.copernicus.org/EPSC2012/EPSC2012-88.pdf).
- Polar sites: good light, limited Earth visibility. Equatorial near-side sites: strong Earth contact, poorer polar lighting. Relays widen the options. [Artemis III study](https://arxiv.org/html/2406.19863v1).
- Most current CLPS landers are solar powered and designed for one lunar day; the night is about 354 hours; surviving it needs batteries, heaters or radioisotope heat. Night survival depends on both sunlight and direct-to-Earth availability. [NASA night-survival slides](https://ntrs.nasa.gov/api/citations/20220018215/downloads/Overnight%20Power%20and%20Thermal%20Solutions%20for%20Small%20Landers%20final2.pdf), [NASA CLPS slides](https://ntrs.nasa.gov/api/citations/20220018194/downloads/CLPS-StN-20221206-somervill.pdf).

## The questions
| # | Question | Why we ask | Used how | Scored today |
|---|---|---|---|---|
| 1 | Robotic or crewed? | Crewed stays and comms needs differ | Presets the stay length; context | No (context) |
| 2 | Main goal (science, resources, technology demo, outreach) | Resource goals care about shadowed regions | Shown in the "not checked" list | No (needs shadowed-region data) |
| 3 | Earliest landing date | Date sets the lighting | Start of the window | Yes |
| 4 | How flexible is the date (fixed, 2 weeks, 1 month) | Artemis kept several windows open | Tries 5 start dates, keeps the best per site | Yes |
| 5 | How long do you stay | Sunlight need follows stay length | Window length | Yes |
| 6 | How does the lander get power through the dark | Most landers die at night | Longest dark stretch allowed | Yes |
| 7 | How long can you go without hearing from Earth | Direct-to-Earth link drives site choice | Longest Earth blackout allowed | Yes (geometry only) |
| 8 | Where on the Moon | Poles vs near side vs far side trade-off | Filters sites by position | Yes |
| 9 | Include sites with no terrain data | Flat horizon can flatter a site | Include flagged, or leave out | Yes |
| 10 | What matters most (power, contact, balance) | Breaks ties between sites | Ranking weights (our assumption) | Yes |
| 11 | Steepest slope you can land on | Slope is a core safety factor | Recorded | No (needs slope data) |

## Ranking rule (assumption, shown on screen)
1. Sites that meet every requirement on the cautious reading come first, then "possibly" (optimistic reading only), then the rest.
2. Within a group: weighted share of the stay. Power first 60% Sun / 10% Earth / 30% both; contact first 10 / 60 / 30; balanced 35 / 30 / 35.
3. Sun and Earth visibility are geometric. They are not power, a communications link, or landing safety.
