# NASA Space Apps Challenge: Lunar South Pole Landing Site Evaluation

> Status: planning only. The datasets and resources (Resources tab) are not released yet; more may be added before the hackathon begins.

## Summary

Missions to the Moon's south pole face extreme lighting and communication constraints, and planning them takes careful coordination between science and engineering teams. Tools for determining Sun and Earth positions at candidate landing sites exist, but their complicated interfaces make it difficult to evaluate critical information efficiently.

**Challenge:** create an intuitive tool or application that lets mission planners, educators, and the public compare landing sites and dates quickly, visualizing Sun and Earth positions relative to the horizon to assess power generation potential and direct-to-Earth communication windows.

## Background

NASA's Commercial Lunar Payload Services (CLPS) program and other lunar missions depend on careful selection of landing sites and dates that balance the needs of both science and engineering teams. One of the most significant challenges is understanding the local lighting and communication environment at a potential landing site.

- The **Sun's position** determines power availability for solar arrays and thermal conditions for equipment.
- The **Earth's position** determines whether direct communication is possible without relay satellites.

This is particularly acute at the Moon's south pole, where many future missions are planned due to the presence of water ice and other scientifically valuable resources. The geometry creates extreme variations in solar illumination and Earth visibility across lunar days and seasons. Small changes in landing location or date can dramatically affect both power generation potential and communication windows, making rapid site evaluation critical.

Mission development rarely proceeds on a fixed timeline. Hardware problems, launch delays, or other factors often force planners to reconsider the original landing date and location. Engineers then need to quickly evaluate alternative sites in the same region, or alternative dates at the same site, to see how the change affects feasibility. A tool for rapid, intuitive comparison of multiple scenarios would accelerate this decision-making and help teams find viable alternatives when constraints shift.

Existing tools (NASA's Quickmap, Moon Trek, the JPL Horizons System) are built for detailed analysis and are often hard for non-specialists to use for rapid scenario comparison. Evaluating each site-date combination means navigating multiple interfaces and interpreting raw data. This leaves a gap between available technical data and accessible tools for agile mission planning. An intuitive interface that translates complex ephemeris and topographic data into clear, comparable visualizations could bridge that gap.

## Objectives

The solution may include:

1. **Interactive site selection and comparison**
   - Curated list of notable landing sites: Apollo missions, future CLPS targets, other commercial lunar missions, other countries' lunar programs.
   - Custom lunar coordinate input.
   - Side-by-side or sequential comparison of multiple sites to assess trade-offs.
2. **Date and time flexibility**
   - Select landing dates and times.
   - Explore how conditions change across lunar days or seasons, to understand how schedule changes affect feasibility.
3. **Sun and Earth position visualization**
   - Show Sun and Earth positions relative to the horizon at a selected site and date.
   - Show time remaining before sunset or Earthset (directly impacts operations and power generation windows).
4. **Power and communication assessment**
   - Key metrics: solar elevation angle (power generation efficiency), duration of sunlight, Earth visibility windows.
   - Let planners quickly judge whether a site-date combination is viable.
5. **Multiple visualization approaches**
   - 2D maps, 3D surface visualizations, or other creative representations of the spatial relationships between landing site, Sun, and Earth.
6. **Temporal dynamics**
   - Animations or timeline views showing how Sun and Earth positions change over a lunar day or across multiple days, to show the duration and timing of operational windows.
7. **Accessibility across skill levels**
   - Detailed technical information for mission planners making rapid decisions.
   - Also usable by educators and the general public curious about why the Moon presents distinct engineering challenges.

Be creative: a web app, mobile app, interactive visualization, educational game, or another format, as long as it makes rapid site evaluation clear and efficient.

## Potential Considerations (optional)

### Technical approach

- **Ephemeris data** (positions and motions of celestial bodies) can be calculated with tools like the JPL Horizons System, or taken from pre-computed datasets.
- **Lunar topography** from sources like the Lunar Orbiter Laser Altimeter (LOLA) can support realistic surface visualizations and accurate horizon calculations.
- **No atmosphere:** without atmospheric refraction, the horizon is set by local terrain and the edge of the lunar sphere as seen from the landing site.
- **Solar elevation angle** is a key power metric; consider displaying it prominently.

### User experience

- Prioritize rapid scenario comparison: evaluate multiple site-date combinations efficiently.
- Communicate time remaining before sunset or Earthset clearly; it is critical operational information.
- Make the extreme differences between lunar and terrestrial conditions apparent and compelling.
- Help users understand why small location or date changes have large impacts on feasibility.

### Data and accuracy

- Account for actual topography; terrain elevation significantly affects horizon positions and visibility windows.
- Consider Earth libration (wobble) and the Moon's orbital variations.
- South pole terrain is complex: consider how to represent steep slopes and deep craters that create extreme shadow conditions.

### Engagement and impact

- Support coordination between science and engineering teams during mission development.
- Help teams respond quickly when schedule changes or hardware delays force date or location adjustments.
- Serve as an educational tool for students and the public on lunar exploration challenges and why mission planning is complex.

## Resources

Refer to the Resources tab on the challenge page. Data and resources are not yet released; more may be added before the hackathon begins.

## Open items (to fill in once resources drop)

- [ ] Dataset list and formats (ephemeris, LOLA topography, etc.)
- [ ] Site list source (Apollo, CLPS, other programs)
- [ ] Tech stack decision
- [ ] Scope for MVP vs. stretch features
