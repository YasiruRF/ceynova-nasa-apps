#!/usr/bin/env python3
"""Check that docs/CeyNova_Tasks.xlsx and docs/PHASES.md describe the same plan.

Fails (exit 1) with a plain list of problems if:
  - a task ID is missing from one file, or duplicated
  - a status is not one of the allowed values
  - an owner is not P1..P4
  - a dependency names a task that does not exist, or the dependencies form a loop
Run from anywhere:  python tools/check_plan.py
"""
import pathlib
import re
import sys

from openpyxl import load_workbook

ROOT = pathlib.Path(__file__).resolve().parent.parent
XLSX = ROOT / "docs" / "CeyNova_Tasks.xlsx"
PHASES = ROOT / "docs" / "PHASES.md"
STATUSES = {"Not started", "In progress", "Blocked", "In review", "Done"}
OWNERS = {"P1", "P2", "P3", "P4"}
ID_RE = re.compile(r"T\d+\.\d+")


def key(task_id):
    a, b = task_id[1:].split(".")
    return int(a), int(b)


def main():
    problems = []
    ws = load_workbook(XLSX)["Tasks"]
    cols = {str(c.value).strip(): c.column for c in ws[1] if c.value}
    for needed in ("ID", "Owner", "Depends on", "Status"):
        if needed not in cols:
            sys.exit(f"Tracker has no '{needed}' column.")

    rows = {}
    deps_of = {}
    for r in range(2, ws.max_row + 1):
        tid = ws.cell(row=r, column=cols["ID"]).value
        if not tid:
            continue
        tid = str(tid).strip()
        if tid in rows:
            problems.append(f"{tid}: duplicated in the tracker")
        rows[tid] = r

    for tid, r in rows.items():
        if not ID_RE.fullmatch(tid):
            problems.append(f"{tid}: not a valid task id")
        status = ws.cell(row=r, column=cols["Status"]).value
        if status not in STATUSES:
            problems.append(f"{tid}: status {status!r} is not one of {sorted(STATUSES)}")
        owner = ws.cell(row=r, column=cols["Owner"]).value
        if owner not in OWNERS:
            problems.append(f"{tid}: owner {owner!r} is not P1..P4")
        for dep in ID_RE.findall(str(ws.cell(row=r, column=cols["Depends on"]).value or "")):
            if dep not in rows:
                problems.append(f"{tid}: depends on {dep}, which does not exist")
            deps_of.setdefault(tid, []).append(dep)

    # dependencies must not form a loop
    state = {}

    def visit(node, path):
        if state.get(node) == 2:
            return
        if state.get(node) == 1:
            problems.append("dependency loop: " + " -> ".join(path + [node]))
            return
        state[node] = 1
        for nxt in deps_of.get(node, []):
            visit(nxt, path + [node])
        state[node] = 2

    for tid in rows:
        visit(tid, [])

    phases_ids = re.findall(r"^### (T\d+\.\d+) — ", PHASES.read_text(encoding="utf-8"), flags=re.M)
    if len(phases_ids) != len(set(phases_ids)):
        problems.append("PHASES.md has a duplicated task heading")
    for tid in sorted(set(rows) - set(phases_ids), key=key):
        problems.append(f"{tid}: in the tracker but has no '### {tid} — ' block in PHASES.md")
    for tid in sorted(set(phases_ids) - set(rows), key=key):
        problems.append(f"{tid}: in PHASES.md but missing from the tracker")

    if problems:
        print("Plan check FAILED:")
        for p in problems:
            print(" -", p)
        sys.exit(1)
    print(f"Plan check OK: {len(rows)} tasks, tracker and PHASES.md agree.")


if __name__ == "__main__":
    main()
