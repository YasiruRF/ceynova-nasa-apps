# CeyNova — Lunar Landing Site Navigator

NASA Space Apps Challenge 2026, Colombo. Building is under way (live status in `CeyNova_Tasks.xlsx`). These documents are the plan and the specification. Decisions are final unless the team lead reopens them.

## Start here (humans and AI agents)

1. `PHASES.md` — the task list, working rules, commit protocol, prompt template, open items.
2. `CONTRACTS.md` — file formats, geometry, API and shader contracts. **Follow exactly.**
3. The spec files named in your task (below).
4. `Mistakes.md` — errors to avoid. Read it before writing any science or UI text.
5. `CeyNova_Tasks.xlsx` — the same tasks with status columns, per person.

## Files

| File | What it is |
|---|---|
| `PHASES.md` | 67 tasks in 8 phases, owners, dependencies, acceptance, cut order, open items |
| `CeyNova_Tasks.xlsx` | Task tracker (Tasks, By person, Phases, People, Cut order, Keys and accounts, Open items) |
| `CONTRACTS.md` | Conventions, ephemeris format, site and horizon formats, backend API, TypeScript interfaces, clock store, shader contract |
| `../CLAUDE.md` and folder `CLAUDE.md` files | Rules for AI agents: follow the phases, check these docs, small tracked commits |
| `../CONTRIBUTING.md` | Rules for people and for pull requests (template in `../.github/`) |
| `progress/<ID>.md` | One append-only log per task, written by `../tools/update_task.py` |
| `API_KEYS.md` | Accounts, secrets and environment variables (no NASA source needs a key) |
| `Prerequisites.md` | Download and install commands with verified file sizes |
| `Design_Language.md` | Visual language (Praxis palette, red accent, more visible whites) |
| `Mistakes.md` | Common engineering mistakes to avoid |
| `Data_Source.md` | Challenge Resources tab and links collected by the team |
| `challenge-description.md` | The challenge text as supplied |
| `Part01` to `Part11` | The specifications (below) |
| `archive/` | Superseded: the earlier handoff document and the first audit |

## Specifications

| Part | Topic |
|---|---|
| `Part01_Product_Shape.md` | Product shape, three-scale zoom, 2D companion |
| `Part02_Sites.md` | Ten curated sites, three fidelity tiers, data sources and coordinates |
| `Part03_Fidelity_and_Horizon.md` | Horizon method, visibility states, DEM-edge rule, lander class |
| `Part04_Pipeline.md` | SPICE ephemeris, backend, validation, challenge-listed resources |
| `Part05_Time_and_Coordinates.md` | Date range, windows, events, custom coordinates |
| `Part06_Metrics.md` | Metrics, margins, vocabulary |
| `Part07_Visualisations.md` | Every visual element, palette, explainers, time controls |
| `Part08_Comparison_and_Scoring.md` | A/B scenarios, delay explorer, mission profiles, scoring |
| `Part09_Stack_and_Hosting.md` | Stack, repository layout, hosting, offline |
| `Part10_Power_Model.md` | Optional illustrative solar input panel |
| `Part11_Delivery_Plan.md` | Pitch, submission checklist, stop rules (roles and task assignment are in `PHASES.md`) |

## Precedence

If documents disagree: `CONTRACTS.md` wins for formats and interfaces, then the Part files, then `PHASES.md`. Report the conflict to the owner named in `CONTRACTS.md` rather than choosing silently.

## Conventions

- UTC; latitude planetocentric, south negative; longitude east-positive; azimuth clockwise from north.
- **Unverified** means a fact not confirmed against a primary source. Check it before relying on it. The list is in `PHASES.md`.
- Every number is tagged NASA data, derived or assumption.

## Event facts (fill in at T0.3)

| Fact | Value | Confirmed by |
|---|---|---|
| Start of hacking | Started (2026-11-14) | Team lead |
| Pitch slot (15 November) | `unverified` | |
| Submission deadline | 2026-11-15 23:59 (local time) | Team lead |
| Building before the start allowed? | `unverified` | |
