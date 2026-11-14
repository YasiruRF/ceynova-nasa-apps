# CeyNova — Lunar Landing Site Navigator

An interactive, 3D, gamified web app for comparing lunar landing sites and dates by when the **Sun** and **Earth** are above the local horizon, terrain included. Built for the **NASA Space Apps Challenge 2026** (Colombo) by team CeyNova.

> **Status: in development.** Gate G1 has passed (SPICE matches Horizons). Built so far: the ephemeris and site catalogue, the horizon engine and four terrain-aware horizon files, the TypeScript ephemeris, geometry, clock and power modules, the sphere shaders, the design system and the floating panel manager. Not built yet: visibility and metrics, scoring, the timeline, charts and comparison views, the 3D scenes and the site sky view. Live status is in [`docs/CeyNova_Tasks.xlsx`](docs/CeyNova_Tasks.xlsx). The specification, contracts and task list are in [`docs/`](docs/); features described here beyond that list are the plan, not working software.

## What it will do

- **Compare sites and dates.** Ten curated sites (Apollo, CLPS, Artemis-region and other missions) plus custom coordinates, side by side, or the same site shifted by days.
- **Show the real sky.** A first-person view with the terrain skyline, and the Sun and Earth at true angular size, driven by one clock.
- **Answer operational questions.** How long is the Sun above the terrain horizon? When is the next sunset or Earthset? What changes if the mission slips a week? A delay explorer scans a year of start dates.
- **Be honest about uncertainty.** Every result is clear, marginal or blocked, reported as ranges, with a fidelity label (terrain-aware or geometric) and a tag saying whether each number is NASA data, derived, or an assumption.
- **Zoom from the solar system to a landing site** in one continuous camera path, on a phone as well as a laptop.

## What it will not claim

Line of sight to Earth is not a communication link. A clear Sun is not delivered power. Nothing here certifies landing safety. Flat-horizon results are never presented as terrain-aware.

## How it works

1. **SPICE** (NASA/NAIF kernels, `MOON_ME` frame) produces the Sun and Earth positions for every half hour, in yearly files.
2. **The browser** turns those into local azimuth and elevation for any site, using the geometry in [`docs/CONTRACTS.md`](docs/CONTRACTS.md).
3. **LOLA terrain** (NASA PGDA digital elevation models) gives each south-polar site a horizon profile. A small backend computes one on demand for custom points, with a geometric fallback if it is unavailable.
4. **JPL Horizons** independently checks the results. It is a validation source, not the computation source.

## Repository layout

| Path | Content |
|---|---|
| `docs/` | Specification, task list, contracts, progress logs |
| `web/` | The app (React, TypeScript, Vite, raw WebGL2) |
| `pipeline/` | SPICE ephemeris, horizon engine, validation |
| `backend/` | Horizon API service (FastAPI) |
| `data/` | Generated data (kernels and DEMs are downloaded, not committed) |
| `tools/` | Project scripts, including `update_task.py` |
| `CLAUDE.md`, `CONTRIBUTING.md` | Rules for AI agents and for people |

## For the team

- **Start with** [`docs/README.md`](docs/README.md), then your tasks in [`docs/PHASES.md`](docs/PHASES.md) or [`docs/CeyNova_Tasks.xlsx`](docs/CeyNova_Tasks.xlsx).
- **Rules for commits and pull requests:** [`CONTRIBUTING.md`](CONTRIBUTING.md).
- **Rules for AI coding agents:** [`CLAUDE.md`](CLAUDE.md) and the `CLAUDE.md` in each folder.
- **Downloads and setup:** [`docs/Prerequisites.md`](docs/Prerequisites.md). **Accounts and keys:** [`docs/API_KEYS.md`](docs/API_KEYS.md) (no NASA source needs a key).

## Data and credits

NASA/JPL NAIF SPICE kernels; NASA PGDA LOLA digital elevation models and polar illumination products; NASA/JPL Horizons; NASA NSSDC Apollo coordinates; LROC landing-region pages; Quickmap and Moon Trek used as visual cross-checks. The final list of datasets actually used, and the AI tools used and where, will be recorded in `docs/citations.md` and `docs/ai_disclosure.md` (tasks T7.2). Space Apps is a NASA challenge; this project is not endorsed by NASA.

## Licence

Not yet decided. Do not reuse the code until a licence is added.
