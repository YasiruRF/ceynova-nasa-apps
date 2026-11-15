# Parallel Gemini Agent Safety & Scope Rules

Read and follow these rules whenever multiple Gemini agents work in this repository in parallel.

## 1. Workspace & Branch Isolation
- **Never share a working directory** between two active agents. Each agent must run in its own `git worktree` (e.g. `git worktree add ../wt-<task-id> -b task/<ID>-short-name origin/main`) or isolated branch workspace.
- **Never run `git checkout`, `git switch`, `git reset`, or `git stash`** in a shared working tree—this will overwrite or disrupt another agent's uncommitted work.
- **Never commit or push directly to `main`.** Every task goes on its own `task/<ID>-short-name` branch.

## 2. Strict File Allowlist (Explicit Scope Only)
- Before editing anything, write down your **exact allowed file list** from the task prompt (plus `docs/progress/<ID>.md` if logging commits).
- **Only create or edit files on your allowlist.** Do not touch, refactor, format, or "clean up" any file outside your allowlist.
- **Shared/high-conflict files — STOP and ask the user before editing:**
  - `docs/CONTRACTS.md`, `docs/PHASES.md`, `docs/CeyNova_Tasks.xlsx`
  - `web/src/core/types.ts`, `web/src/core/config.ts`, `web/src/App.tsx`, `web/package.json`
  - `backend/main.py`, `web/public/progress.html`
  If your task requires changing one of these shared files, pause and coordinate with the user instead of editing it concurrently.

## 3. Safe Staging & Commits (Commit Only Your Files)
- **Never use `git add -A`, `git add .`, `git add -u`, or `git commit -a`.**
- Stage **only** your assigned files by exact path:
  ```powershell
  git add path/to/your_file.ts path/to/your_file.test.ts docs/progress/<ID>.md
  ```
- **Pre-commit verification (mandatory before every `git commit`):**
  1. Run `git diff --cached --name-only` and verify every staged path is on your allowlist. If anything else is staged, run `git reset HEAD <extra-file>` immediately.
  2. Run the relevant tests for your files and confirm they pass.
- **Never touch another agent's files:** leave any unrelated modified or untracked files untouched in the working tree.
- Follow the repository commit format (`CONTRIBUTING.md` §3 & `.github/workflows/ci.yml`):
  - Subject: `<ID>: imperative summary` (or `docs:` / `contract:` / `ci:` / `tools:`)
  - Body: `Why:` and `Docs:` lines
  - Trailer: `AI-Assisted: gemini`

## 4. Forbidden Commands in Parallel Sessions
Never run any of these without explicit user approval:
- `git add -A` / `git add .` / `git commit -a`
- `git checkout -- .` / `git restore .` / `git clean -fd`
- `git reset --hard` / `git push --force`
- `git merge` / `git rebase` across active agent branches without user coordination

## 5. End-of-Task Report
When finished, report:
1. Your branch name and commit SHA(s).
2. Exact list of files you modified/created (matching your allowlist).
3. Exact test/build commands run and their observed results.
4. Any shared-file dependency or out-of-scope issue noticed (without fixing it).
