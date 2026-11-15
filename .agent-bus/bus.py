#!/usr/bin/env python3
"""Lightweight file-based message bus for two parallel Gemini CLI terminals."""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

BUS_DIR = Path(__file__).resolve().parent
INBOX_DIR = BUS_DIR / "inbox"
ARCHIVE_DIR = BUS_DIR / "archive"
HISTORY_FILE = BUS_DIR / "history.log"


def ensure_dirs(agent: str | None = None) -> None:
    """Ensure bus directories exist."""
    INBOX_DIR.mkdir(parents=True, exist_ok=True)
    ARCHIVE_DIR.mkdir(parents=True, exist_ok=True)
    if agent:
        (INBOX_DIR / agent).mkdir(parents=True, exist_ok=True)
        (ARCHIVE_DIR / agent).mkdir(parents=True, exist_ok=True)


def utc_now() -> str:
    """Return current UTC timestamp in ISO-8601 format."""
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def cmd_send(args: argparse.Namespace) -> int:
    """Atomically write a message to the target agent's inbox."""
    sender = args.sender.upper()
    target = args.target.upper()
    ensure_dirs(target)

    if args.file:
        body = Path(args.file).read_text(encoding="utf-8")
    elif args.msg is not None:
        body = args.msg
    else:
        body = sys.stdin.read()

    ts_ns = time.time_ns()
    filename = f"{ts_ns}_{sender}_to_{target}.json"
    inbox_target = INBOX_DIR / target
    tmp_path = inbox_target / f".{filename}.tmp"
    final_path = inbox_target / filename

    payload = {
        "id": filename,
        "timestamp": utc_now(),
        "from": sender,
        "to": target,
        "message": body,
    }
    tmp_path.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp_path, final_path)

    log_line = f"[{payload['timestamp']}] {sender} -> {target}: {body.replace(chr(10), ' ')[:200]}\n"
    with HISTORY_FILE.open("a", encoding="utf-8") as f:
        f.write(log_line)

    print(f"Sent {filename} ({sender} -> {target})")
    return 0


def drain_inbox(agent: str, keep: bool = False) -> list[dict]:
    """Read all pending messages for an agent and optionally archive them."""
    agent = agent.upper()
    ensure_dirs(agent)
    inbox_agent = INBOX_DIR / agent
    archive_agent = ARCHIVE_DIR / agent

    files = sorted(p for p in inbox_agent.iterdir() if p.is_file() and not p.name.startswith(".") and p.suffix == ".json")
    messages: list[dict] = []
    for fpath in files:
        try:
            data = json.loads(fpath.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as exc:
            data = {"id": fpath.name, "error": str(exc), "raw": fpath.read_text(encoding="utf-8", errors="replace")}
        messages.append(data)
        if not keep:
            os.replace(fpath, archive_agent / fpath.name)
    return messages


def format_messages(messages: list[dict]) -> str:
    """Format messages for readable terminal output."""
    parts = []
    for msg in messages:
        if "error" in msg:
            parts.append(f"--- [CORRUPT: {msg.get('id')}] {msg['error']} ---")
        else:
            parts.append(
                f"--- [{msg['timestamp']}] FROM {msg['from']} TO {msg['to']} ({msg['id']}) ---\n"
                f"{msg['message']}"
            )
    return "\n\n".join(parts)


def cmd_read(args: argparse.Namespace) -> int:
    """Read pending messages for an agent."""
    messages = drain_inbox(args.agent, keep=args.keep)
    if not messages:
        print(f"No unread messages for {args.agent.upper()}.")
        return 0
    print(format_messages(messages))
    return 0


def cmd_watch(args: argparse.Namespace) -> int:
    """Block until at least one message arrives for an agent, then print and archive it."""
    agent = args.agent.upper()
    ensure_dirs(agent)
    deadline = time.monotonic() + args.timeout if args.timeout > 0 else None

    while True:
        messages = drain_inbox(agent, keep=args.keep)
        if messages:
            print(format_messages(messages))
            return 0
        if deadline is not None and time.monotonic() >= deadline:
            print(f"Watch timed out after {args.timeout}s with no messages for {agent}.")
            return 1
        time.sleep(args.interval)


def cmd_status(_args: argparse.Namespace) -> int:
    """Show unread inbox counts and recent history."""
    ensure_dirs()
    print("=== Agent Bus Status ===")
    for agent_dir in sorted(INBOX_DIR.iterdir()):
        if agent_dir.is_dir():
            count = sum(1 for p in agent_dir.iterdir() if p.is_file() and not p.name.startswith(".") and p.suffix == ".json")
            print(f"Inbox {agent_dir.name}: {count} unread")
    if HISTORY_FILE.exists():
        lines = HISTORY_FILE.read_text(encoding="utf-8").splitlines()
        print("\n=== Recent History (last 10) ===")
        for line in lines[-10:]:
            print(line)
    else:
        print("\nNo history yet.")
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Two-agent file message bus.")
    sub = parser.add_subparsers(dest="command", required=True)

    p_send = sub.add_parser("send", help="Send a message to an agent.")
    p_send.add_argument("--from", dest="sender", required=True, help="Sender ID (e.g. A or B)")
    p_send.add_argument("--to", dest="target", required=True, help="Target ID (e.g. B or A)")
    p_send.add_argument("--msg", help="Message text")
    p_send.add_argument("--file", help="Path to a file containing the message text")
    p_send.set_defaults(func=cmd_send)

    p_read = sub.add_parser("read", help="Read unread messages for an agent.")
    p_read.add_argument("--agent", required=True, help="Agent ID (e.g. A or B)")
    p_read.add_argument("--keep", action="store_true", help="Do not archive messages after reading")
    p_read.set_defaults(func=cmd_read)

    p_watch = sub.add_parser("watch", help="Wait for a new message and exit when one arrives.")
    p_watch.add_argument("--agent", required=True, help="Agent ID (e.g. A or B)")
    p_watch.add_argument("--interval", type=float, default=1.0, help="Poll interval in seconds (default: 1.0)")
    p_watch.add_argument("--timeout", type=float, default=0.0, help="Timeout in seconds (0 = wait forever)")
    p_watch.add_argument("--keep", action="store_true", help="Do not archive messages after reading")
    p_watch.set_defaults(func=cmd_watch)

    p_status = sub.add_parser("status", help="Show inbox counts and recent history.")
    p_status.set_defaults(func=cmd_status)

    return parser


def main() -> int:
    parser = build_parser()
    args = parser.parse_args()
    return args.func(args)


if __name__ == "__main__":
    raise SystemExit(main())
