"""Tests for tools/update_task.py. They build their own tiny tracker, so they never touch the real one."""
import importlib.util
import pathlib
import sys

import pytest
from openpyxl import Workbook, load_workbook

HERE = pathlib.Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("update_task", HERE / "update_task.py")
ut = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ut)

HEADERS = ["ID", "Task", "Depends on", "What to do", "Done when", "Status", "Notes"]


@pytest.fixture
def tracker(tmp_path, monkeypatch):
    wb = Workbook()
    ws = wb.active
    ws.title = "Tasks"
    ws.append(HEADERS)
    ws.append(["T0.1", "First", "", "do a", "done a", "Not started", None])
    ws.append(["T0.2", "Second", "T0.1", "do b", "done b", "Not started", None])
    path = tmp_path / "tracker.xlsx"
    wb.save(path)
    monkeypatch.setattr(ut, "PROGRESS_DIR", tmp_path / "progress")
    return path


def run(monkeypatch, *args):
    monkeypatch.setattr(sys, "argv", ["update_task.py", *args])
    ut.main()


def cell(path, task_row, header):
    ws = load_workbook(path)["Tasks"]
    col = HEADERS.index(header) + 1
    return ws.cell(row=task_row, column=col).value


def test_status_and_note_are_written_and_logged(tracker, monkeypatch, tmp_path):
    run(monkeypatch, "T0.1", "--status", "In progress", "--note", "started", "--xlsx", str(tracker))
    assert cell(tracker, 2, "Status") == "In progress"
    assert "started" in cell(tracker, 2, "Notes")
    assert "In progress" in (tmp_path / "progress" / "T0.1.md").read_text()


def test_refuses_to_start_when_dependency_not_done(tracker, monkeypatch):
    with pytest.raises(SystemExit) as e:
        run(monkeypatch, "T0.2", "--status", "In progress", "--xlsx", str(tracker))
    assert e.value.code not in (0, None)
    assert cell(tracker, 3, "Status") == "Not started"


def test_dependency_check_passes_once_dependency_is_done(tracker, monkeypatch):
    run(monkeypatch, "T0.1", "--status", "Done", "--xlsx", str(tracker))
    run(monkeypatch, "T0.2", "--status", "In progress", "--xlsx", str(tracker))
    assert cell(tracker, 3, "Status") == "In progress"


def test_force_overrides_dependency_check(tracker, monkeypatch):
    run(monkeypatch, "T0.2", "--status", "In progress", "--force", "--note", "agreed with lead", "--xlsx", str(tracker))
    assert cell(tracker, 3, "Status") == "In progress"


def test_log_only_leaves_spreadsheet_alone(tracker, monkeypatch, tmp_path):
    before = tracker.read_bytes()
    run(monkeypatch, "T0.1", "--log-only", "--note", "added a test", "--xlsx", str(tracker))
    assert tracker.read_bytes() == before
    assert "added a test" in (tmp_path / "progress" / "T0.1.md").read_text()


def test_field_edit_changes_text_column(tracker, monkeypatch):
    run(monkeypatch, "T0.1", "--field", "Done when", "--value", "new rule", "--xlsx", str(tracker))
    assert cell(tracker, 2, "Done when") == "new rule"
    assert cell(tracker, 2, "What to do") == "do a"


def test_bad_task_id_is_rejected(tracker, monkeypatch):
    with pytest.raises(SystemExit):
        run(monkeypatch, "X9", "--note", "x", "--xlsx", str(tracker))


def test_unknown_task_is_rejected(tracker, monkeypatch):
    with pytest.raises(SystemExit):
        run(monkeypatch, "T9.9", "--note", "x", "--xlsx", str(tracker))


def test_field_requires_value(tracker, monkeypatch):
    with pytest.raises(SystemExit):
        run(monkeypatch, "T0.1", "--field", "Done when", "--xlsx", str(tracker))
