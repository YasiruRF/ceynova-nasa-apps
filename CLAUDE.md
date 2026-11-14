# CLAUDE.md — CeyNova, Lunar Landing Site Navigator

Instructions for any AI coding agent working in this repository. They apply to every session. Folder-level `CLAUDE.md` files add stricter rules for that folder; read them too.

**The documents in `docs/` are the specification.** Never write code, change code, or add a dependency without first checking them. Humans' rules for the same work are in `CONTRIBUTING.md`; read it before you commit or open a pull request.

## 1. What this project is

A web app that lets mission planners, educators and the public compare lunar landing sites and dates by showing when the Sun and Earth are above the local horizon (including terrain), for the NASA Space Apps Challenge 2026. It is a 3D, gamified, data-driven experience on raw WebGL2, with every number computed from NASA data. Nothing is built until a task in `docs/PHASES.md` says so.

## 2. Before you touch anything (every session)

1. **Know your task.** Work on exactly one task ID from `docs/PHASES.md` (for example `T1.5`). If the user has not given you one, ask. Do not choose a task yourself.
2. **Read, in this order:**
   1. `docs/README.md`
   2. your task's block in `docs/PHASES.md` (what to do, deliverable, done-when, specs)
   3. `docs/CONTRACTS.md` (formats and interfaces; follow exactly)
   4. every spec file listed in the task (`docs/Part01` to `Part11`)
   5. `docs/Mistakes.md`
   6. `docs/Design_Language.md` if you touch any visual
   7. the folder's own `CLAUDE.md`
3. **Check dependencies.** A task may start only when every task in its "Depends on" is Done. `python tools/update_task.py <ID> --status "In progress" --note "..."` checks this for you and refuses otherwise. Do not use `--force` unless the user tells you to, and then say why in the note.
4. **Say your plan** to the user in three bullets before editing: what you will change, which files, how you will test it. Wait for a go-ahead if anything is unclear.
5. **Work on your own branch:** `task/<ID>-short-name`. Never commit to `main`.

## 3. Stay inside the phases

- Do only what your task's "Do" and "Done when" say. No extra features, refactors, renames or "improvements" in other files.
- If you notice a problem outside your task, do not fix it. Write it down in your pull request under "Noticed, not done" and tell the user.
- Do not start work from a later phase, even if it looks easy. Phase order is in `docs/PHASES.md`.
- The cut order in `docs/PHASES.md` lists optional work. Do not add optional features unless your task is that feature.
- Decisions in `docs/PHASES.md` ("Decisions already made") are final. Do not reopen them. If you think one is wrong, say so and stop.

## 4. While you work

- **Docs first, always.** Before adding code, find the section of the docs that governs it. Before adding a dependency, check `docs/Part09_Stack_and_Hosting.md`. The dependency list there is complete; do not add libraries (no three.js, no chart library, no state library, no CSS framework).
- **Contracts are not yours to change.** If `docs/CONTRACTS.md` is wrong or missing something your task needs, stop, explain the problem to the user, and wait. Do not edit it to match your code.
- **Never invent.** No made-up coordinates, sources, numbers, dates, spacecraft dimensions or NASA values. If you do not know something, write `unverified` and say so. Assumptions are labelled assumption, derived results derived, NASA values NASA data.
- **Fixed vocabulary:** "Sun above terrain horizon", "line of sight to Earth", "Both Sun and Earth visible". Never "sunlit", "power available", "communication", "best site", or "landing safe".
- **Never present flat-horizon results as terrain-aware.** Always carry the tier label.
- **Never show unvalidated numbers as real data** until gate G1 (T1.2) has passed. Mock data must be labelled mock on screen.
- **Tests are part of the task.** Write the tests named in "Done when". Run them before every commit.
- **Keep the docs true.** If your change alters behaviour a document describes, update that document in its own commit with the prefix `docs:`. If you change a task's scope, edit its block in `docs/PHASES.md` and its row in `docs/CeyNova_Tasks.xlsx` together (use `tools/update_task.py` for the spreadsheet) and tell the user.

## 5. Commits: small, one change each, and tracked

Commit after **every logical change**, not at the end. One function with its test, one file, or one documentation edit is one commit. A session normally produces many commits. Never batch unrelated changes. A reviewer must be able to read the commit list and understand exactly what you did, in order.

For each commit:

1. Run the tests that apply. Do not commit failing code. If a test fails for a reason outside your task, say so; do not hide it.
2. Record it: `python tools/update_task.py <ID> --log-only --note "one plain sentence about this change"`. This adds one line to `docs/progress/<ID>.md`.
3. Stage only the files you meant to change, including the log file: `git add <files> docs/progress/<ID>.md`. Never `git add -A` or `git add .`.
4. Commit with this format:

```
<ID>: short summary in the imperative (about 60 characters)

Why: one or two sentences on the reason, not a list of what changed.
Docs: <the spec or contract section you followed, e.g. CONTRACTS section 4>

AI-Assisted: claude
```

   The `AI-Assisted:` trailer names the tool that wrote the code (`claude`, `gemini`, `codex`, or `none`). It is used to compile the competition's AI disclosure, so it must be accurate.

Spreadsheet status (`docs/CeyNova_Tasks.xlsx`) is updated with the script, never by hand and never by regenerating it:

| When | Command |
|---|---|
| You start | `python tools/update_task.py <ID> --status "In progress" --note "started"` |
| You are blocked | `python tools/update_task.py <ID> --status "Blocked" --note "reason"` |
| You open the pull request | `python tools/update_task.py <ID> --status "In review" --note "PR opened"` |

Only the team lead sets `Done`, after merging. If the spreadsheet conflicts with `main`, take `main`'s version and re-run your update commands. Do not try to merge a binary file.

## 6. Finishing

1. Make sure everything is committed and each commit has its log line. Nothing left uncommitted.
2. Run the full test suite for the area you changed.
3. Open a pull request with `gh pr create` using the template in `.github/pull_request_template.md`, filled in completely. Read `CONTRIBUTING.md` section 4 first. The reader is the team lead, who must be able to understand and merge it quickly, so write in plain language.
4. Put the task ID in the title: `T1.5: Horizon engine`.
5. Set the status to `In review` with the script.
6. **Wait for the automatic checks (CI).** After you push, watch them with `gh pr checks`. If one is red, fix it with a new small commit; never disable or skip a check, and never merge. Tests that need downloaded data must skip themselves when it is absent, because CI has none. See `CONTRIBUTING.md` section 5b.
7. **Never merge your own pull request and never push to `main`.**
8. End the session by telling the user: what is done, what is not, what you could not verify, and what to check by hand.

## 7. Stop and ask the user when

- the task is unclear, or contradicts a spec or contract
- a dependency is not Done
- you would have to change a contract, add a dependency, or touch files outside your task
- a number from a NASA source or tool disagrees with the specification
- anything needs a secret, an account, a download over a few megabytes, or a command that changes the system (package installs, deleting files, force pushes)
- tests fail and you cannot tell why

## 8. Never

- Commit secrets, `.env`, kernels, DEMs, validation rasters, `node_modules`, `.venv` or build output.
- Print, log or paste an API key, token or password anywhere (code, commit, pull request, chat).
- Use `git add -A`, `git push --force`, `git reset --hard`, or rewrite shared history.
- Delete files you did not create without asking.
- Edit another person's task files except to fix a bug that blocks you, and then tell them.
- Use libraries or services not listed in `docs/Part09_Stack_and_Hosting.md`.
- Present assumptions as NASA measurements.

## 9. Map

| Path | Content | Folder rules |
|---|---|---|
| `docs/` | Specification, tasks, contracts | read first |
| `docs/progress/` | One text log per task | append only, via the script |
| `web/` | The app (React, TypeScript, Vite) | `web/CLAUDE.md` |
| `web/src/gl/` | WebGL2 renderer and shaders | `web/src/gl/CLAUDE.md` |
| `pipeline/` | SPICE, ephemeris and horizon generators | `pipeline/CLAUDE.md` |
| `backend/` | Horizon API service | `backend/CLAUDE.md` |
| `data/` | Generated data; kernels and DEMs are downloaded, not committed | see `docs/Prerequisites.md` |
| `tools/` | Project scripts, including `update_task.py` | |
| `.github/` | Pull request template | |

People and owners: `docs/PHASES.md` (P1 science and metrics, P2 web app, P3 data and backend, P4 UI/UX and shaders and team lead).
