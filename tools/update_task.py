#!/usr/bin/env python3
"""Record progress on a CeyNova task.

Two jobs:
  1. Update the Status and Notes cells of ONE task row in docs/CeyNova_Tasks.xlsx.
  2. Append a dated line to docs/progress/<TASK-ID>.md (plain text, so it never causes merge conflicts).

Examples:
  python tools/update_task.py T1.5 --status "In progress" --note "started ray march"
  python tools/update_task.py T1.5 --log-only --note "added flat-DEM test"        # per-commit log, spreadsheet untouched
  python tools/update_task.py T1.5 --status "In review" --note "PR opened, all 4 tests pass"

Needs openpyxl (pip install openpyxl inside a virtual environment). It is never installed automatically.
"""
import argparse
import datetime
import pathlib
import re
import sys

try:
    from openpyxl import load_workbook
except ImportError:
    sys.exit("openpyxl is required to update the spreadsheet: install it in a virtual environment (pip install openpyxl). "
             "Use --log-only to skip the spreadsheet.")

ROOT = pathlib.Path(__file__).resolve().parent.parent
DEFAULT_XLSX = ROOT / "docs" / "CeyNova_Tasks.xlsx"
PROGRESS_DIR = ROOT / "docs" / "progress"
STATUSES = ["Not started", "In progress", "Blocked", "In review", "Done"]
TASK_RE = re.compile(r"^T\d+\.\d+$")
EDITABLE_FIELDS = {"What to do", "Deliverable", "Done when", "Specs", "Task"}


def header_map(ws):
    return {str(c.value).strip(): c.column for c in ws[1] if c.value is not None}


def find_rows(ws, cols):
    """Return {task_id: row_number} for every task row."""
    rows = {}
    for r in range(2, ws.max_row + 1):
        v = ws.cell(row=r, column=cols["ID"]).value
        if v:
            rows[str(v).strip()] = r
    return rows


def append_log(task_id, status, note):
    PROGRESS_DIR.mkdir(parents=True, exist_ok=True)
    path = PROGRESS_DIR / f"{task_id}.md"
    if not path.exists():
        path.write_text(f"# {task_id} progress log\n\nOne line per change. Newest at the bottom. Plain text on purpose, so it never conflicts.\n\n")
    stamp = datetime.datetime.now().strftime("%Y-%m-%d %H:%M")
    with path.open("a") as f:
        f.write(f"- {stamp} | {status or '-'} | {note or ''}\n")
    return path


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("task_id", help="for example T1.5")
    ap.add_argument("--status", choices=STATUSES, help="new status for the task")
    ap.add_argument("--note", help="short plain-language note")
    ap.add_argument("--field", choices=sorted(EDITABLE_FIELDS), help="change a task's text column (use together with --value). "
                    "Edit the same block in docs/PHASES.md by hand in the same commit.")
    ap.add_argument("--value", help="new text for --field")
    ap.add_argument("--log-only", action="store_true", help="append to docs/progress/<ID>.md only; leave the spreadsheet alone")
    ap.add_argument("--force", action="store_true", help="allow In progress / In review / Done even if dependencies are not Done")
    ap.add_argument("--xlsx", default=str(DEFAULT_XLSX), help="path to the tracker (default docs/CeyNova_Tasks.xlsx)")
    a = ap.parse_args()

    if not TASK_RE.match(a.task_id):
        sys.exit(f"Task id must look like T1.5, got {a.task_id!r}")
    if bool(a.field) != bool(a.value is not None):
        sys.exit("--field and --value must be given together.")
    if not a.status and not a.note and not a.field:
        sys.exit("Give --status, --note and/or --field with --value.")
    if a.log_only and (a.status or a.field):
        sys.exit("--log-only cannot change the spreadsheet; drop --log-only or --status/--field.")

    if not a.log_only:
        path = pathlib.Path(a.xlsx)
        if not path.exists():
            sys.exit(f"Tracker not found: {path}")
        wb = load_workbook(path)  # formulas are kept; Excel recalculates when the file is opened
        ws = wb["Tasks"]
        cols = header_map(ws)
        for needed in ("ID", "Status", "Notes", "Depends on"):
            if needed not in cols:
                sys.exit(f"Tracker has no '{needed}' column. Do not rename the headers.")
        rows = find_rows(ws, cols)
        if a.task_id not in rows:
            sys.exit(f"{a.task_id} is not in the tracker. Known ids: {', '.join(rows)}")
        r = rows[a.task_id]

        if a.status in ("In progress", "In review", "Done"):
            deps = re.findall(r"T\d+\.\d+", str(ws.cell(row=r, column=cols["Depends on"]).value or ""))
            open_deps = [d for d in deps if d in rows and ws.cell(row=rows[d], column=cols["Status"]).value != "Done"]
            if open_deps and not a.force:
                sys.exit(f"{a.task_id} depends on tasks that are not Done: {', '.join(open_deps)}.\n"
                         "Stick to the phases: finish or coordinate those first, or re-run with --force and say why in --note.")

        if a.field:
            if a.field not in cols:
                sys.exit(f"Tracker has no '{a.field}' column.")
            ws.cell(row=r, column=cols[a.field]).value = a.value
        if a.status:
            ws.cell(row=r, column=cols["Status"]).value = a.status
        if a.note:
            cell = ws.cell(row=r, column=cols["Notes"])
            line = f"{datetime.date.today().isoformat()}: {a.note}"
            cell.value = f"{cell.value}\n{line}" if cell.value else line
        wb.save(path)
        print(f"Updated {a.task_id} in {path.name}" + (f" -> {a.status}" if a.status else "") + (f" ({a.field} changed)" if a.field else ""))

    note = a.note
    if a.field:
        note = f"[{a.field} changed] {note or ''}".strip()
    log = append_log(a.task_id, a.status, note)
    try:
        shown = log.relative_to(ROOT)
    except ValueError:
        shown = log
    print(f"Logged to {shown}")


if __name__ == "__main__":
    main()
