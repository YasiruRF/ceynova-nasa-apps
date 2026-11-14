# Contributing to CeyNova

For the four team members and the AI agents they use. The AI-specific rules are in `CLAUDE.md`; this file is the human version, plus how pull requests work. Everything is organised around the tasks in `docs/PHASES.md`.

## 1. Where to start

1. Read `docs/README.md`, then your tasks in `docs/PHASES.md` or `docs/CeyNova_Tasks.xlsx` (filter the Owner column).
2. Read `docs/CONTRACTS.md` (formats you must follow) and `docs/Mistakes.md`.
3. Pick the next task whose dependencies are all Done. Do not start a later phase early.
4. Tell the team lead which task you are taking.

## 2. Setup

- Python environment and data downloads: `docs/Prerequisites.md` (task T0.2). Web app: instructions in `web/` once T0.6 is merged.
- Secrets: `docs/API_KEYS.md`. Copy `.env.example` to `.env`. Never commit `.env`.
- Task tracker helper needs `openpyxl` (install it in your own virtual environment).

## 3. Branches and commits

- **One task, one branch:** `task/<ID>-short-name`, created from an up-to-date `main`.
- **Never commit to `main` directly** (after T0.1). Everything goes through a pull request.
- **Small commits.** Commit after every logical change: one function and its test, one file, one documentation edit. A reviewer should be able to read your commit list and see exactly what you did, in order. Do not save everything for one big commit at the end.
- **Message format:**

```
T1.5: add flat-DEM horizon test

Why: proves the horizon is zero on a flat surface before testing real terrain.
Docs: CONTRACTS section 4, tests list

AI-Assisted: claude
```

  First line: task ID, a colon, an imperative summary (about 60 characters). Changes that belong to no task use a prefix instead: `docs:` (documents), `contract:` (an interface change), `ci:` (GitHub Actions) or `tools:` (project scripts); these have no progress log. For Copilot automation commits, CI also accepts `type(scope): summary (T1.5)` if the task ID appears at the end in parentheses. Body: why, and which doc you followed. Trailer: `AI-Assisted: claude | gemini | codex | none`. The trailers are used to write the competition's AI disclosure, so be accurate.
- **Stage files by name.** Do not use `git add -A` or `git add .`.
- **Never commit:** `.env` or any secret; `data/kernels/`, `data/dem/`, `data/validation/`; `node_modules/`, `.venv/`; build output; large files.

## 4. Keeping the plan up to date

Three things are kept current as you work.

| What | How | When |
|---|---|---|
| Per-commit log | `python tools/update_task.py <ID> --log-only --note "what this commit did"` | Every commit. The log line goes in the same commit (`git add docs/progress/<ID>.md`). |
| Status in `docs/CeyNova_Tasks.xlsx` | `python tools/update_task.py <ID> --status "<status>" --note "..."` | When you start (`In progress`), when blocked (`Blocked`), when you open the PR (`In review`). The team lead sets `Done` on merge. |
| `docs/PHASES.md` and the spec files | Edit the text by hand, in a commit with the prefix `docs:` | Only when scope or a decision actually changes. Tell the team lead. |
| Team progress page `web/public/progress.html` | `python tools/build_progress.py --out web/public/progress.html` | In any pull request that changes the tracker or `data/sites.json`, after your last status update. A test warns if it is out of date. |

Why the script and a text log: the spreadsheet is a binary file, and four people editing it on different branches cannot be merged automatically. The script changes one row only. The per-task text log never conflicts. If the spreadsheet conflicts when you update your branch, take `main`'s copy and re-run your update commands.

The script refuses to start a task whose dependencies are not Done. That is intentional: it keeps work in phase order.

## 5. Pull requests

**The reader is the team lead, who must be able to understand and merge it quickly.** Write for someone who has not seen your session.

**Open one when:** the task's "Done when" line is met, tests pass, and everything is committed.

**Title:** `T1.5: Horizon engine` (task ID and the task's title).

**Fill in the whole template** (`.github/pull_request_template.md`; GitHub loads it automatically). The parts that matter most:

1. **Task line:** which task, and whether this finishes it.
2. **Recommendation:** merge, merge after a named check, or not ready, with the reason in one sentence.
3. **In one minute:** what it does and why, in plain language. Explain any technical term the first time.
4. **What changed:** one line per file or group of files.
5. **How to check:** at most three steps, about two minutes, with the exact commands and what you should see.
6. **Evidence:** the test command and its real output; for anything visual, a screenshot or short recording.
7. **Done-when checklist:** copied from `docs/PHASES.md`, ticked honestly. Leave unticked what is not done and say why.
8. **Risks, unverified items, assumptions:** list them. Never hide one.
9. **Noticed, not done:** problems you saw outside your task.
10. **Contracts and docs touched.**
11. **AI use:** which tools wrote what.

**Keep it small.** Aim for under about 400 changed lines. If a task is bigger, split it into several pull requests, each stating which part of the task it covers (for example "T1.5, part 1 of 2") and leaving the task `In progress`.

**Do not:** merge your own pull request, mix two tasks, include unrelated clean-ups, or leave template sections blank.

## 5b. Automatic checks (CI)

GitHub runs `.github/workflows/ci.yml` on every pull request and on every push to `main`. A red cross on your pull request means something must be fixed before it can be merged. The jobs:

| Job | What it checks |
|---|---|
| Repository checks | No secrets, `.env`, downloaded data, build output or files over 5 MB tracked; the PR title and commit subjects include a task ID (either `<ID>: summary`, `docs:/contract:/ci:/tools:` prefixes, or `type(scope): summary (T1.5)`); commits using the `<ID>:` style must include an `AI-Assisted:` trailer |
| Plan and tracker tests | The task tracker and `docs/PHASES.md` list the same tasks; the tracker script's tests pass |
| Web app tests | `npm run build` and `npm test` in `web/`. Skipped until `web/package.json` exists |
| Pipeline and backend tests | `pytest` over `pipeline/` and `backend/`. Skipped until a `requirements.txt` exists there |
| `ci-ok` | Passes only if all of the above passed. This is the single check to require |

Rules for tests so CI can run them:
- Tests that need downloaded data (kernels, DEMs) **must skip themselves when the data is absent**, because CI has none. Tests on small synthetic data run in CI.
- Run the same commands locally before you push: `npm test`, `pytest`, `python tools/check_plan.py`.
- Never "fix" a red check by disabling it. If a check is wrong, tell the team lead.

## 6. Review and merging

- The team lead (P4) merges. AI agents never merge.
- Use **"Create a merge commit"**, not squash, so the small commits stay visible in history.
- After merging, the team lead sets the task to `Done` with `python tools/update_task.py <ID> --status Done --note "merged in #<PR>"`.
- Reviewers look for: the done-when line is met; contracts followed; tests present and passing; vocabulary and labels correct; nothing invented; no secrets or large files; docs updated where behaviour changed.

## 7. Changing a contract or a decision

- `docs/CONTRACTS.md` has an owner per section. Do not change it to fit your code.
- If a contract is wrong or incomplete, write the proposed change in a separate pull request titled `contract: <what>` and ask the owner.
- "Decisions already made" in `docs/PHASES.md` are final unless the team lead reopens them.

## 8. Definition of done

A task is done when: the acceptance line is met; tests were written and pass; the code follows the contracts and the vocabulary; sources and assumptions are recorded and tagged; docs are updated where behaviour changed; the pull request is complete; and the team lead has merged it.

## 9. Honesty rules (these decide the score)

- Never invent data, coordinates, spacecraft figures or sources. Mark unknowns `unverified`.
- Tag every number: NASA data, derived, or assumption.
- Never show flat-horizon results as terrain-aware. Never call line of sight a communication link. Never call a result "landing safe".
- No scene or chart is presented as real data before the first real result (task T1.2) has matched JPL Horizons.
