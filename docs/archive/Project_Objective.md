# CEYNOVA — Lunar Landing Site Navigator
## Comprehensive Project Discussion & Handoff Document

| | |
|---|---|
| **Event** | NASA Space Apps Challenge 2026 — Colombo |
| **Project team** | CeyNova |
| **Prepared** | 13 November 2026 |
| **Purpose** | Transfer the project context, reasoning, proposed features, engineering approach, available references, constraints, and unresolved decisions to another ChatGPT conversation or teammate. |
| **Current stage** | Concept definition / architecture planning |

> **No working application, final feature set, verified numerical results, or implementation is claimed in this document.**

---

## 0. Instructions for the Next ChatGPT Conversation

This document summarizes discussions held while preparing for the **NASA Space Apps 2026 challenge now titled "Lunar Landing Site Navigator"** (previously discussed by the team as the CLPS lunar challenge / CLPS Lunar Mission Browser). The user wants an engineering-grounded, approachable web app for evaluating lunar landing locations and time windows.

**Please continue the conversation from this point rather than restarting the project discussion.** Treat the following as the user's expressed vision and prior brainstorming, *not* as proof that requirements have been finalized or software built. In particular:

- The user's desired features and audience are described in Sections 4–7.
- A **hybrid lunar exploration + mission-planning app** has been **recommended, but not formally selected**.
- The unresolved product-design question is whether the first screen should invite **site-first exploration** or **mission-first planning**; a site-first entry feeding into mission planning has been suggested.
- The team wants to reuse university solar/renewable-energy theory correctly, *without inserting Earth-only formulas into a lunar model*.
- The first implementation must prioritize accurate, sourced astronomical results and transparent assumptions over elaborate 3D visuals.
- Please clearly separate **NASA's official challenge requirements** from **our proposed enhancements**, and distinguish **actual calculated results** from illustrative placeholders.

---

## 1. Team Background and Competition Context

### 1.1 The team

- **Team name:** CeyNova.
- **Four engineering students:** one Electrical & Electronic Engineering student and three Mechatronics Engineering students.
- One of the mechatronics students is especially comfortable coding; other members can support mathematical modelling, data integration, testing, interface design, and presentation.
- The electrical engineering member studied **Renewable Energy Principles**, including solar geometry, collector orientation, shading, radiation, and photovoltaic performance, and wants to apply that knowledge.
- The team has an interest in **AI-assisted/vibe coding**, including using ChatGPT/Codex and related tools to create the web app.

### 1.2 Event and judging context

Based on the supplied **NASA Space Apps Colombo 2026 Contestant Judging Guide**:

- Event dates: **14–15 November 2026**; venue/tracks: in-person at **SLIIT Malabe** and a virtual track.
- Live pitching takes place on **15 November**; the guide describes a **5-minute demonstration/presentation + 5-minute Q&A/feedback**.
- Local judging evaluates five criteria, **10 points each, 50 total per judge**:
  1. **Impact** — usefulness and scale of the problem addressed.
  2. **Creativity** — original or meaningfully improved approach.
  3. **Validity** — scientific grounding, feasibility, usability.
  4. **Relevance** — meeting the selected challenge and meaningfully using NASA data.
  5. **Presentation** — clear storytelling and demonstration.
- Ten separate local subcategory awards include Best Use of Science, Best Use of Data, Best Use of Technology, Galactic Impact, Best Mission Concept, Most Inspirational, Best Storytelling, Global Connection, Art & Technology, and Local Impact.
- **Important:** The local rubric should influence product priorities, but none of our internal feature rankings is an official NASA requirement.

From the supplied **Components of Project — 2026 NASA Space Apps Challenge** document and local judging guide:

- Submit a **50–200-word high-level project summary**.
- Supply **one public demo link**: either a presentation of **at most seven slides** (title slide counts) **or a 30-second video** (English subtitles if presented in another language).
- The link should be publicly accessible without login, password, or special permissions.
- Include further project details: what the app does, how it works, benefits, software/hardware/tools, etc.
- Cite and link the **NASA data/resources actually used**. The supplied submission brief states that at least one NASA challenge resource is required for global awards; the Colombo judging guide also stresses official NASA data.
- Disclose AI/SI tools used and where they were used. Do not generate or alter NASA logos/branding in AI-generated content.
- Avoid including names, voices, or likenesses of minors in the submission demo.

**Primary supplied documents:**
- `Components of Project - NASA Space Apps Challenge.pdf`
- `NASA Space Apps Colombo 2026 Contestant Judging Guide.pdf`
- `NASA Space Apps Challenge.pdf` (provided file primarily contains the *Space Apps Connect Guide*, not the complete challenge-specific statement).

---

## 2. Challenge Understanding: What Problem Are We Solving?

### 2.1 Challenge identity

**Current name:** **Lunar Landing Site Navigator**.

Previously referred to in the discussion as a CLPS-related challenge / **CLPS Lunar Mission Browser**. The team should use the **current official title** in submissions and verify the latest wording and resource list directly on the challenge page.

Previously referenced official challenge page: <https://www.spaceappschallenge.org/2026/challenges/lunar-landing-site-navigator/>

### 2.2 Central challenge, in straightforward terms

Build an **intuitive application** that helps users explore and compare **lunar landing sites and mission dates**, especially in terms of:

1. **Sun position and visibility** — will sunlight reach a chosen site, when, and for how long?
2. **Earth position and visibility** — is Earth visible for potential direct-to-Earth communication, when, and for how long?
3. **Time dependence** — what happens if the mission date or operating period changes?
4. **Comparison and decision support** — which sites/date ranges offer more suitable operational windows for a particular mission scenario?
5. **Accessibility** — communicate technical space-mission information in ways useful to experts **and** non-specialists.

The challenge is about **lunar site and operational-window evaluation**, **not** a full trajectory/descent simulator, spacecraft design project, or definitive landing-safety certification tool.

### 2.3 Why the problem matters

A robotic lunar mission might rely on solar electricity and communication with Earth. At one site, sunlight may be plentiful but Earth obstructed; at another, Earth may be visible but sunlight limited. A delayed landing date can change these conditions. Without a usable comparison tool, interpreting disparate technical datasets can be difficult and slow.

The **lunar south pole** is especially important and difficult:

- The Sun remains low relative to the horizon at high latitudes; terrain can cast very long shadows.
- Deep craters and raised rims create irregular local horizons; the Sun can be geometrically above a flat horizon yet physically blocked.
- Earth can appear close to the local horizon, and its apparent position changes due to **lunar libration** and orbital geometry.
- Sunlight, darkness, Earth visibility, and simultaneous sunlight/communication windows change across mission dates and locations.
- Even nearby sites may experience substantially different visibility because of terrain.

### 2.4 Whiteboard-ready problem statement previously developed

- **Complex lunar environment:** Lunar terrain, extreme lighting conditions, and changing Sun–Earth geometry complicate landing-site and date selection.
- **Sunlight availability:** Low solar elevation and terrain shadows can restrict solar-energy opportunities.
- **Communication limitations:** Direct Earth visibility changes with location, time, libration, and terrain blockage.
- **Time-dependent conditions:** Changes in mission dates may affect operating windows.
- **Complex existing tools:** Technical datasets and astronomical services are difficult for non-specialists to interpret.
- **Limited accessibility:** Engineers, educators, and the public would benefit from a clear, interactive interface.
- **Core challenge:** Use NASA data to visualize and compare lunar landing sites and dates, highlighting sunlight and Earth visibility and their mission-planning implications.

---

## 3. Relevant University Theory: Renewable Energy Principles

Two supplied text briefs (originally `Pasted text.txt` and `Pasted text (2).txt`) summarize **Renewable Energy Principles**, especially Modules 2–5.

### 3.1 Transferable concepts

| University content | Lunar application | Important adaptation |
|---|---|---|
| **Solar altitude/elevation and azimuth** | Show Sun direction at a landing location over time | Use **lunar ephemerides and lunar-local coordinate systems**, not Earth's solar-time formulas |
| **Shading and shadow trajectories** | Model terrain obstructing sunlight | Use a terrain/horizon model with lunar DEM, curvature and azimuth |
| **Incidence angle of solar radiation** | Estimate irradiation on a horizontal/tilted panel | Vector incidence-angle geometry still applies |
| **Collector tilt and sun tracking** | Compare fixed panel orientations and tracking concepts | Lunar day length, polar Sun paths, mechanical constraints differ |
| **Photovoltaic energy conversion** | Optional estimate of instantaneous output or total energy | Need credible lunar-specific efficiency/temperature assumptions |
| **Energy availability, storage and derating** | Explain long darkness intervals and possible battery implications | Avoid Earth NOCT/AM1.5 assumptions as if applicable on the Moon |

Modules dealing mainly with wind, hydro and fuel cells are not central to this particular challenge.

### 3.2 Earth solar-geometry equation: useful concept, **not** a lunar solution

The notes include an Earth-specific expression such as:

$$
\sin\beta = \cos L\cos\delta\cos H + \sin L\sin\delta
$$

It describes the relation between solar elevation, observer latitude, solar declination, and hour angle on Earth. It should **not be dropped into the app unchanged** using Earth values such as the 23.45° declination model or 15°/hour hour-angle rate. Lunar orientation, rotation and orbital geometry differ.

**Preferred solution:** Obtain the Sun/Earth geometric positions for selected **lunar** observer coordinates and UTC times using an authoritative ephemeris service (e.g., **JPL Horizons**), then convert/use them as appropriate for local azimuth/elevation. This naturally captures time-dependent orbital geometry when correctly configured.

### 3.3 Shadow length and terrain obstruction

Flat-ground classroom equation:

$$
L_s=\frac{Y}{\tan\beta}
$$

where `Y` is an obstacle height and `β` is the solar elevation. Example: at a 2° solar elevation, a 2 m obstacle would cast an approximately 57 m shadow on ideal flat ground. **This is a teaching example, not a high-fidelity lunar terrain model.**

A better terrain-aware approach is to calculate a local **terrain-horizon elevation** `H(φ)` at azimuth `φ`. Then evaluate:

$$
C_{\text{Sun}}(t)=\beta_{\text{Sun}}(t)-H(\phi_{\text{Sun}}(t))
$$

The Sun's center is geometrically above the terrain horizon if `C_Sun > 0`. Apply the same concept to Earth:

$$
C_{\text{Earth}}(t)=\beta_{\text{Earth}}(t)-H(\phi_{\text{Earth}}(t))
$$

**Precision qualifications:** Finite Sun/Earth angular diameter, samples near rise/set, DEM uncertainty and interpolation need attention for precise boundaries. A flat-horizon model is acceptable as a plainly identified prototype; it must **not** be marketed as accurate crater-shadow prediction.

### 3.4 Irradiance and optional solar power estimation

The lectures use the broad relationship:

$$
I_{\text{beam,on panel}}=I_{\text{beam}}\cos\theta
$$

A simple illustrative lunar panel-power model:

$$
P(t)\approx G_{\odot}(t)\,A\,\eta\,\max(0,\cos\theta(t))\,V(t)
$$

where:

- `G_⊙(t)` is available extraterrestrial sunlight intensity (affected slightly by Sun–Moon distance);
- `A` is panel area;
- `η` an **assumed** panel efficiency;
- `θ` the incidence angle between Sun rays and panel normal;
- `V(t)` a simplified visibility factor (0/1 for fully blocked/unblocked direct beam).

At ~1,360 W/m², 1 m², 20% assumed conversion efficiency and solar elevation 2° on a flat site:

- Ideal horizontal panel: ~9.5 W.
- Ideal panel normal pointed toward Sun: ~272 W.

Both are **illustrative theoretical values**, not verified outputs for any mission. Actual thermal effects, panel efficiency, dirt, degradation, partial visibility and electric-system losses matter.

The **Moon has essentially no atmosphere**, so do not use terrestrial air-mass attenuation, Rayleigh diffuse-sky assumptions, AM1.5, Earth NOCT thermal formulas or Earth-specific seasonal declination models unchanged.

### 3.5 Key takeaway

**Engineering theory explains the phenomena; NASA data provides lunar-specific inputs; the app translates both into understandable, trustworthy operational insights.** We should avoid rebuilding high-precision orbital mechanics unnecessarily.

---

## 4. User's Desired Product Vision

The user described the following intended application characteristics:

1. **Easy to navigate, not restricted to technical experts.** The motivation includes future wider accessibility of lunar activity, but the near-term focus should be credible for today's mission planners, researchers, students, educators and curious public. **Do not pitch the app primarily as a tool for present-day lunar tourists.**
2. **Interactive site selection:** Curated locations may include past **Apollo** landing sites, future/current **CLPS** mission targets, other commercial mission targets, and significant sites from other countries' lunar programs. Allow **custom coordinates**, if the available calculation pipeline truly supports them.
3. **Site comparison:** Compare multiple locations side-by-side or sequentially to show trade-offs.
4. **Flexible date and time:** Select landing date/time and a mission period; examine effects of scheduling changes over lunar days.
5. **Sun and Earth visualization:** Show each object's apparent direction relative to a site horizon; indicate upcoming sunset/Earthset and related timing when calculable.
6. **Power and communications assessment:** Show solar elevation, duration of sunlight, Earth visibility intervals, and potentially estimated solar output. Earth visibility indicates potential **line of sight**, **not** a proven radio link.
7. **Multiple visualization styles:** 2D map, graphs, horizon views, possible 3D site/moon representation.
8. **Temporal dynamics:** Animate/timeline Sun and Earth movement; show windows of light, darkness and communication.
9. **Accessibility across skill levels:** Beginner-friendly text and visualizations; optional technical layers for experts.
10. **Model realism:** Take into account **lunar libration**, orbital changes and the complex lunar south-pole terrain (crater walls, ridges, shadows) where possible and explicitly indicate limits where not.

The user has **not yet chosen a final list of landing sites, the final calculation scope, or the UI architecture**.

---

## 5. Proposed Product Positioning & User Experience

### 5.1 Positioning

**Suggested identity:** A **lunar mission exploration and decision-support platform** that helps users **Explore → Compare → Understand → Decide**.

Avoid presenting it as a certified landing-safety tool or as a full mission-feasibility simulator. The tool focuses on **solar and direct-to-Earth geometric opportunities** and related interpretation.

### 5.2 Target audiences

- **Public / educators / students:** Learn why lunar conditions differ from Earth's; explore mission sites with approachable explanations and clear visuals.
- **Engineering / mission-planning users:** Inspect graphs, dates, coordinate values, model assumptions, terrain/horizon treatment, source attribution, exportable data, comparisons.

**Design principle: progressive disclosure.** Provide natural-language summaries first; make scientific plots, data source metadata and mathematical assumptions accessible through expandable details. Both audiences can use the same underlying calculation engine.

### 5.3 Three main activities/screens under discussion

#### A. Explore the Moon

- Select known sites on an interactive lunar map.
- Read concise site descriptions and coordinates.
- See site conditions on an interactive date/time slider.
- Optional terrain imagery and 3D context.

#### B. Compare landing scenarios

- Compare two sites on the same date, or one site across different dates.
- Show key metrics, line charts and aligned operational windows.
- Highlight trade-offs rather than returning a mysterious unqualified score.

#### C. Understand the environment

- Visualize Sun and Earth relative to a local horizon and terrain.
- Animate apparent movement over lunar days.
- Explain how shadows and Earth visibility windows arise.

### 5.4 Open primary-navigation decision

Two possible starting flows were discussed:

- **Site-first:** The home page lets users explore/select a lunar site, then opens its conditions and comparison controls. This is inviting for non-experts.
- **Mission-first:** The home page asks for mission duration, date, and sunlight/comms needs, then suggests/ranks alternatives. This is a stronger engineering workflow but may intimidate beginners.

**Current recommendation, not a decision:** **Hybrid** — site-first exploration as entry point with an obvious route to mission-oriented comparison/planning.

### 5.5 Three product styles considered

| Direction | Description | Trade-off |
|---|---|---|
| **A: Analysis dashboard** | Data tables, mission windows, graphs, comparisons | Lower visual wow factor; clearer scientific focus |
| **B: Interactive lunar explorer** | Large 3D Moon, visualization-first experience | High visual appeal but comparatively high implementation cost |
| **C: Hybrid mission planner** | 2D map + accurate engineering dashboard + horizon visual | **Recommended** balance of engagement, feasibility and scientific relevance |

**No approach has been formally committed to.**

---

## 6. Suggested Feature Priorities

These are **our suggested development priorities**, not a verbatim official checklist.

### 6.1 Minimum useful product (MVP)

- Curated list of accurately referenced lunar landing locations with clear coordinate convention.
- Select location, landing/start date and analysis time interval.
- Display time-dependent **Sun** local elevation and azimuth.
- Display time-dependent **Earth** local elevation and azimuth.
- Calculate/display **geometric horizon** visibility (Sun and Earth) with explicit flat/smooth-horizon labeling if terrain isn't included.
- Show usable **time-series charts**, both-object visibility intervals, and a combined timeline.
- Compare two sites or two dates, with clearly defined metrics.
- Beginner-friendly interpretation, technical details on demand, and prominent data-source citations.

### 6.2 High-value next features

- 2D lunar map with interactive site pins.
- Site-first exploration and side-by-side comparison UX.
- **Mission delay simulation:** e.g., shift intended landing time by 7 days and compare what changes.
- Plain-English interpretation of differences, including assumptions and warnings.
- A readable local-horizon diagram/sky-view.
- Precomputed, cited NASA datasets for a stable demo independent of external API uptime.

### 6.3 Advanced features if time/data processing permit

- Terrain-aware Sun/Earth visibility using **NASA LOLA** digital elevation model for a limited, validated set of regions/sites.
- More sophisticated horizon-profile or local 3D terrain rendering.
- Simplified solar-panel output and battery/darkness-window analysis.
- Optional requirements filtering (minimum sunlight duration, maximum Earth blackout duration).
- Custom coordinate/date queries for broader coverage; export charts/CSV.

### 6.4 Critical guardrails

- Do **not** fabricate mission data or imply a demo placeholder is a real calculation.
- Do **not** label flat-horizon astronomical visibility as verified **terrain-aware sunlight**.
- Do **not** equate Earth line of sight with guaranteed communications: antenna, pointing, link margin and ground-station availability are additional factors.
- Do **not** declare overall **landing safety** or full mission feasibility solely from Sun/Earth data.
- Do **not** overload the MVP with detailed battery chemistry, full PV equivalent circuits, full spacecraft simulations or expensive global 3D terrain processing.

---

## 7. Distinctive Proposed Feature: Mission Date Shift / Delay Scenario

This was identified as an especially compelling, easy-to-explain feature that adds **decision support** rather than just another data graph.

**Scenario:** A lander is expected to operate at Site A for a chosen period, but the mission slips by seven days.

Suggested workflow:

1. User selects a landing site, start time and mission duration.
2. App shows baseline sunlight windows, Earth line-of-sight windows and overlap.
3. User chooses **Delay mission by 7 days** (or another offset).
4. App recalculates the intervals for the shifted dates.
5. App highlights changes: gains/losses in sunlight, longest darkness period, Earth communication gaps, etc.
6. Optionally compare another site and explain which scenario better meets **user-defined** operating constraints.

**Example language:** "Candidate B has a longer sunlight window during this interval, but also experiences a longer direct-to-Earth visibility gap." Such statements must use **real computed results** when presented in the final product.

This can anchor the 5-minute demonstration and demonstrate why selecting the *date*, not just the site, matters.

---

## 8. Engineering / Data Processing Architecture

### 8.1 Conceptual data flow

```text
User chooses lunar site + UTC date/time range
                    |
                    v
        Lunar ephemeris calculations
        (Sun & Earth directions)
                    +
        Local horizon / DEM information
        (optional, limited supported sites)
                    |
                    v
       Visibility / clearance calculation
                    |
                    v
   Window analysis + comparison metrics
                    |
                    v
      Web dashboard + explanations
```

### 8.2 Suggested authoritative data sources

- **JPL Horizons:** <https://ssd.jpl.nasa.gov/horizons/> — obtain time-dependent celestial positions for properly configured lunar-surface observer sites. Verify the exact observer specification, coordinate reference frame and output conventions before relying on it.
- **NAIF SPICE:** <https://naif.jpl.nasa.gov/> — alternative/more controllable geometry computation if Horizons response formatting or use case becomes difficult.
- **NASA LRO/LOLA topography:** <https://pgda.gsfc.nasa.gov/products/78> — candidate lunar south-pole topographic data source; inspect actual product coverage/resolution/metadata.
- **NASA lunar polar illumination:** <https://pgda.gsfc.nasa.gov/products/69> — candidate reference material for validation/comparison; verify temporal scope (e.g., averages vs specific-date calculations).
- Official challenge **Resources** page should be checked for any required/recommended datasets. The exact final NASA resource URLs and chosen files must be logged for the submission.

**Data integrity:** Cite actual datasets used, not merely NASA websites visited. Maintain source names, version/coverage, coordinate system, temporal sampling, assumptions and any pre-processing steps.

### 8.3 Key calculations / outputs

At time `t` and selected site:

- `sun_alt(t)` / `sun_az(t)` — Sun elevation and azimuth in a consistent local lunar frame.
- `earth_alt(t)` / `earth_az(t)` — Earth elevation and azimuth.
- `horizon(az)` — modeled local-horizon elevation for a terrain-aware site; `0°` only for a declared idealized flat-horizon model.
- `sun_clearance(t) = sun_alt(t) − horizon(sun_az(t))`.
- `earth_clearance(t) = earth_alt(t) − horizon(earth_az(t))`.
- Determine sampled intervals when Sun/Earth are above the chosen horizon, and **simultaneous** intervals.
- Summaries over the selected period: fraction of period in sunlight, Earth visibility percentage, longest continuous darkness, longest communication blackout, sunlight/Earth overlap, upcoming rise/set transitions where resolvable.

**Sampling caution:** Coarse hourly timestamps can miss brief visibility events. Report sampling resolution and use interpolation/refinement near detected transitions, with uncertainty where appropriate.

### 8.4 Levels of scientific fidelity

#### Level 1 — Geometric/idealized visibility

- Can potentially support custom lunar coordinates and broad periods more easily.
- Uses reliable astronomy, but **assumes idealized unobstructed horizon**.
- Useful for validating the app and showing general geometry; must not be called a full polar illumination analysis.

#### Level 2 — Terrain-aware visibility

- Requires LOLA DEM and horizon algorithm (distance/azimuth, topography, lunar curvature; DEM resolution).
- Should first be limited to a **small set of supported sites** and tested against NASA reference products.
- Potentially much more compelling and scientifically relevant near the south pole.

### 8.5 Lunar libration and orbital variation

Do not invent a simple sinusoidal "Earth wobble" model. Correctly configured **Horizons/SPICE** calculations should represent changing Earth direction due to lunar dynamics and libration. Verify output behavior for the selected lunar site with a few reference checks.

### 8.6 Potential solar power calculation

Treat power as **optional**, not a substitute for the core visibility analysis. If implemented, clearly identify assumptions about panel orientation, area, efficiency and whether the Sun is obstructed. A graphical power estimate is useful only if the physical basis is transparent.

---

## 9. Recommended Technical Stack & Work Allocation

**Candidate stack (not yet installed or confirmed):**

| Layer | Candidate choice | Purpose |
|---|---|---|
| Frontend | **React** or **Next.js** with TypeScript | Interactive browser app |
| Styling | **Tailwind CSS** | Fast, responsive UI |
| Charts | **Recharts** or **Plotly** | Solar/Earth elevation and visibility timelines |
| Scientific pipeline | **Python + NumPy** | Ephemeris data processing, window calculations, validation |
| Geometry data | **JPL Horizons**, potentially **SPICE** | Time-dependent Sun/Earth positions |
| Lunar topography | **LOLA** data | Future terrain-horizon modeling |
| Sharing/versioning | **GitHub** | Collaborative repository, release, public project source |
| AI assistance | **ChatGPT / Codex** or similar coding assistants | Generate/review code, tests and explanations; disclose use in submission |

**Pragmatic deployment approach:** Precalculate a small, real, validated dataset for curated sites and a documented set of dates. Store results as JSON/CSV and load them in the web app for a robust demo. Later add live custom-coordinate/date requests via an API/backend or appropriate offline ephemeris engine.

**Why not start with 3D?** A globe is attractive but its performance, map registration, DEM loading and 3D lighting add substantial complexity. Prioritize correct results, intuitive 2D controls, good charts and one strong end-to-end comparison first.

### Proposed distribution across four students

1. **Science/math lead:** Solar/Earth geometry interpretation, physics assumptions, visibility metrics, numerical sanity checks.
2. **NASA data integration lead:** Horizons/LOLA access, parsing, coordinate conventions, validation and clean data files.
3. **Web application lead:** React components, charting, state handling, data connection, deployment.
4. **User experience/testing/presentation lead:** User journey, map/horizon visualization, test cases, source attribution, demo and Q&A.

The technically strongest coder should **not** be the sole contributor to the software; the other team members can own data, tests and UI elements in parallel.

---

## 10. Suggested Implementation Order

The event is imminent (14–15 November 2026), so scope discipline is essential.

### Stage 1: Validate one real site and date

- Confirm official challenge resources and the site's real name/coordinates.
- Successfully retrieve/compute Sun and Earth local elevation/azimuth for that site.
- Confirm UTC conventions, coordinates and azimuth reference.
- Plot results for a short time interval and sanity-check plausible trends.
- Explicitly document the horizon assumption.

**Definition of done:** Real, traceable Sun/Earth time-series data for one site.

### Stage 2: Build the minimal interactive app

- Curated site dropdown or map pins.
- Date/time and period controls (within available dataset coverage).
- Solar/Earth elevation charts, simple metrics and timeline.
- Clearly show selected site, analysis interval and source.

**Definition of done:** A working user flow from site selection to visible, sourced results.

### Stage 3: Site/date comparison

- Choose second site **or** shift date and show differences.
- Add longest gaps and simultaneous windows.
- Build a clear explanation of what changed and why it matters.

**Definition of done:** One repeatable, convincing mission comparison story.

### Stage 4: Standout enhancement, only if stable

Choose **one**:
- Terrain-aware solar/Earth horizon at one supported lunar-south-pole region;
- An excellent interactive local horizon view;
- Explainable mission delay/criteria matching;
- Simplified solar-energy analysis using labeled assumptions.

Do not attempt every stretch goal at the cost of stability.

### Stage 5: Validate, document and pitch

- Check selected positions and time steps against authoritative calculations.
- Label limitations, data source, coverage and precision.
- Run at least one distinct scenario that demonstrates a meaningful change in windows.
- Prepare public repo/deployed app and demo artifact, observe submission constraints.
- Practice the **5-minute pitch**, then likely questions about libration, terrain, data provenance, timing precision and practical usefulness.

---

## 11. Proposed User Interface: Specific Elements

### Main application (site-first hybrid concept)

**Navigation:** Explore | Compare | How it Works / About Data.

#### Explore screen

- Interactive 2D Moon map with curated pins.
- Searchable site list plus custom coordinate entry **if supported**.
- Date and UTC time selector, mission duration/period selector.
- Brief site background and location confidence/coordinate metadata.
- Cards: Sun elevation, Earth elevation, next sunset / Earthset, sunlight fraction, Earth visibility fraction.
- Main time-series chart and colored sunlight/Earth/both timeline.
- Expandable "Scientific details" with formulas, assumptions and cited NASA data.

#### Compare screen

- Two sites at same time, or same site at different dates.
- Side-by-side metrics and aligned timeline/chart.
- Highlight largest differences and meaningful trade-offs.
- "Delay mission by N days" control; recalculate/reload as allowed by data coverage.

#### Learn/visualization screen

- Simple horizon diagram or animated day timeline showing movement of Sun/Earth.
- Text explaining the Moon's long day, low polar Sun angles, libration and terrain effects.
- Scientific fidelity indicator: "Geometric (smooth horizon)" vs "Terrain-aware (LOLA)".

**Accessibility:** Responsive layout, readable contrast, no unnecessary jargon, clear legend and simple tooltips, advanced explanations optionally shown.

### Demo-only visual examples from earlier discussion

The earlier chat displayed conceptual dashboard cards, such as **78% sunlight, 62% Earth visibility, 20-hour darkness, and 31-hour communication gap**. **Those numbers were fictional illustrative placeholders, not NASA-derived results. They must NEVER appear as factual values in the submitted app without being replaced by verified calculations.**

---

## 12. Demo Narrative and Scoring Strategy

**Proposed five-minute story:**

1. **Problem:** On the lunar south pole, even nearby landing sites can have different sunlight and Earth-visibility conditions due to terrain and changing geometry.
2. **Input:** Select a real lunar site and a proposed mission start date/time.
3. **Evidence:** Show sourced Sun/Earth positions and calculated time windows.
4. **Change:** Shift the mission start by seven days, or compare a second site.
5. **Insight:** Explain the trade-off with simple language backed by graphs.
6. **Credibility:** Show the NASA datasets, scientific assumptions, validation and limitations.
7. **Impact:** Conclude that people from different technical backgrounds can explore these decisions without mastering several separate astronomy tools.

**Match to judging criteria:**

- **Impact:** Makes lunar site/date comparison accessible and actionable.
- **Creativity:** Date-shift comparison and intuitive exploration linked to meaningful calculations.
- **Validity:** NASA position/topography data, transparent algorithms, test comparisons and fidelity indicators.
- **Relevance:** Focuses squarely on landing-site, sunlight, Earth-viewing and time windows.
- **Presentation:** A clear narrative and a reliable live demo rather than a large list of disconnected features.

Possible local award strengths: **Best Use of Science**, **Best Use of Data**, and **Best Use of Technology**, depending on execution.

---

## 13. Critical Decisions Still Open

These points **were not finalized** in the discussion and should be handled collaboratively rather than silently assumed:

1. **Home-page emphasis:** Site-first lunar explorer or mission-first planner? The recommendation was site-first leading to comparison.
2. **First supported locations:** Which 2–5 real landing sites should be featured? Should they focus on lunar south pole (higher scientific challenge) or include familiar Apollo sites (educational appeal)?
3. **Time coverage:** Which mission date ranges are precomputed, and how much custom flexibility is practical in the hackathon?
4. **Accuracy tier:** Can the team implement and validate LOLA terrain-horizon calculations for at least one location, or should version 1 prominently use geometric/flat horizon?
5. **Frontend approach:** React/Vite versus Next.js; hosting platform; whether a Python backend is needed for the first demo.
6. **Visualization:** A 2D map plus horizon graphic first, or minimal 3D after core function works?
7. **Power model:** Is panel-power estimation valuable enough relative to the core Sun/Earth visibility work?
8. **Comparison logic:** Metrics-only explanatory comparison versus optional user-set requirements; avoid arbitrary unvalidated "best landing site" scores.
9. **Source coverage:** How will all selected sites, NASA-derived data, custom coordinates and date ranges be clearly labeled and verified?
10. **Presentation/deployment:** Which one public, stable demo artifact and project links will be submitted?

**Recommended immediate next question to the team:** "What should a new user do in the first 20 seconds: choose a location to explore, or define a hypothetical mission?" Then agree on **one end-to-end demo scenario** and build it before expanding the feature list.

---

## 14. Sample Acceptance Criteria and Test Cases

Suggested tests to make the project credible (all still to be implemented):

- **Coordinates:** Known site lat/long appear correctly; lunar coordinate conventions are documented.
- **Time:** UTC dates and offsets are not silently mixed with Sri Lanka local time or another timezone.
- **Geometry:** Sun/Earth positions vary over time and are cross-checked against the chosen NASA ephemeris output.
- **Basic visibility:** With a flat-horizon model, negative elevation should not be marked above horizon; a boundary near zero is treated carefully.
- **Horizon:** If terrain mode is active, terrain blockage changes results in a testable, physically plausible way.
- **Comparison:** Switching sites/dates changes the correct subset of results; data coverage warnings appear when outside precalculated intervals.
- **Window metrics:** Totals, percentages and longest intervals are computed with a defined sampling interval and handling of endpoints.
- **Usability:** A first-time user can complete the select → analyze → compare journey without knowing what libration means.
- **Attribution:** Each derived chart can be traced to a named NASA dataset/model, date range and modeling assumption.
- **Demo robustness:** Site and date controls, source data and graphs work even if NASA APIs are temporarily inaccessible.

---

## 15. Relevant Files and Links to Carry Into the Next Chat

### Files supplied in this conversation/project

1. **`Pasted text.txt`** — detailed high-level overview of Renewable Energy Principles, including solar geometry, radiation, photovoltaics and other renewable sources.
2. **`Pasted text (2).txt`** — more detailed solar-energy module notes/equations: solar position, shading, radiation, photovoltaic fundamentals, temperature and arrays.
3. **`Components of Project - NASA Space Apps Challenge.pdf`** — submission project summary, demo link rules, AI disclosure, NASA dataset citations and resource listings.
4. **`NASA Space Apps Colombo 2026 Contestant Judging Guide.pdf`** — event rules, 5+5-minute pitching, 50-mark main rubric, subcategories and submission checks.
5. **`NASA Space Apps Challenge.pdf`** — supplied PDF containing the 2026 Space Apps Connect Guide and participation/discussion instructions.

**Note:** In a separate chat, uploaded files are not necessarily automatically available. Reattach any files the assistant needs to inspect in detail; this Markdown is intended as a portable summary, not a full substitute for the original source material.

### Useful web starting points

- NASA Space Apps challenge: <https://www.spaceappschallenge.org/2026/challenges/lunar-landing-site-navigator/> (verify official URL/current details)
- JPL Horizons: <https://ssd.jpl.nasa.gov/horizons/>
- NAIF SPICE: <https://naif.jpl.nasa.gov/>
- NASA Planetary Geodynamics Data Archive / LOLA topography: <https://pgda.gsfc.nasa.gov/products/78>
- NASA polar illumination products: <https://pgda.gsfc.nasa.gov/products/69>
- Space Apps Connect: <https://github.com/nasa/spaceapps/>

### Verification note

The scientific explanations above consolidate prior conversations and supplied course summaries. Some NASA links and official-challenge interpretations originated in earlier chat research; **the next assistant should verify them before using them as hard implementation requirements**. URLs can move, datasets can have limited coverage, and source data must be checked for resolution, time span and coordinate conventions.

---

## 16. The Single Most Important Takeaway

**CeyNova should aim to turn NASA lunar position and terrain information into an accurate, approachable comparison tool that helps users understand how *where* and *when* a lunar mission operates affects sunlight and direct-to-Earth visibility.**

The user's engineering coursework provides the conceptual framework; NASA ephemerides and lunar data provide the actual inputs. The strongest near-term product is likely a **hybrid, site-first exploration interface with mission-window comparisons**, built incrementally and with clear scientific limits. The priority is **a functioning, demonstrable, data-backed workflow**, not a feature-rich but unvalidated simulation.

---

## 17. Copy-Paste Prompt for a Fresh Chat

> We are a four-person engineering team named **CeyNova**, competing in NASA Space Apps 2026 on the **Lunar Landing Site Navigator** challenge. I've attached a comprehensive project handoff Markdown document summarizing our conversation, intended features, relevant Renewable Energy Principles course theory, NASA datasets, judging criteria, software architecture proposals and open decisions. Please read it as our current context. We have **not built the app yet**. Help us first **finalize an achievable MVP and the main user journey**, separating official challenge requirements from proposed features. Then guide us step by step to get **one real, validated lunar-site Sun/Earth visibility analysis** running and displayed in an interactive React web app. Prioritize correctness, NASA data attribution, and a compelling demonstration; do not assume that terrain-aware shadowing or arbitrary-coordinate support works until verified.

