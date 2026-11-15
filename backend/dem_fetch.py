"""Get the backend's DEM onto local disk (T6.5; backend/CLAUDE.md rule 3, docs/API_KEYS.md).

The 80 m LOLA south polar DEM (189,158,392 bytes, docs/Prerequisites.md) is not in the repository. Two ways in:

    python -m backend.dem_fetch          # at image build time (backend/Dockerfile): the file is baked into the image
    (automatic)                          # at server start, in a background thread, when DEM_URL is set and the file is missing

The download goes to `<target>.part` and is renamed only when the byte count matches the server's Content-Length
(and DEM_BYTES, when set), so a half-downloaded file is never used. An interrupted download resumes with a range request.
Until the file is in place, /health reports "dem": null and /horizon returns 503 busy, so the app falls back to a
labelled geometric horizon (CONTRACTS section 5).
"""
from __future__ import annotations

import os
import sys
import threading
import urllib.request
from pathlib import Path

DEFAULT_DIR = Path(os.environ.get("TMPDIR", "/tmp")) / "ceynova-dem"
CHUNK = 1 << 20
TIMEOUT_S = 60
USER_AGENT = "ceynova-backend/1.0"

_lock = threading.Lock()
_thread: threading.Thread | None = None
_last_error: str | None = None


def dem_url() -> str | None:
    raw = os.environ.get("DEM_URL", "").strip()
    return raw or None


def target_path() -> Path | None:
    """Where the DEM lives: DEM_PATH if set, else a temp folder named after DEM_URL's file. None if neither is set."""
    raw = os.environ.get("DEM_PATH", "").strip()
    if raw:
        return Path(raw)
    url = dem_url()
    if url:
        return DEFAULT_DIR / url.rstrip("/").rsplit("/", 1)[-1]
    return None


def expected_bytes() -> int | None:
    raw = os.environ.get("DEM_BYTES", "").strip()
    return int(raw) if raw else None


def _remote_size(url: str) -> int | None:
    req = urllib.request.Request(url, method="HEAD", headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=TIMEOUT_S) as r:
        n = r.headers.get("Content-Length")
    return int(n) if n else None


def download(url: str, target: Path, want: int | None = None, opener=urllib.request.urlopen) -> Path:
    """Download url to target via target.part, resuming a partial file. Raises if the final size is wrong."""
    target.parent.mkdir(parents=True, exist_ok=True)
    part = target.with_name(target.name + ".part")
    have = part.stat().st_size if part.exists() else 0
    headers = {"User-Agent": USER_AGENT}
    if have:
        headers["Range"] = f"bytes={have}-"
    with opener(urllib.request.Request(url, headers=headers), timeout=TIMEOUT_S) as r:
        status = getattr(r, "status", 200)
        if have and status != 206:  # server ignored the range: start again
            have = 0
        total = r.headers.get("Content-Length")
        total = int(total) + have if total else None
        with open(part, "ab" if have else "wb") as f:
            while True:
                buf = r.read(CHUNK)
                if not buf:
                    break
                f.write(buf)
    got = part.stat().st_size
    for label, n in (("server Content-Length", total), ("DEM_BYTES", want)):
        if n is not None and got != n:
            raise IOError(f"DEM download incomplete: {got} bytes, {label} says {n}")
    os.replace(part, target)
    return target


def ensure_dem() -> Path | None:
    """Download the DEM if DEM_URL is set and the target is missing. Returns the path when the file is present."""
    target = target_path()
    if target is None:
        return None
    if target.is_file():
        return target
    url = dem_url()
    if url is None:
        return None
    return download(url, target, expected_bytes())


def _run_in_background() -> None:
    global _last_error
    try:
        ensure_dem()
        _last_error = None
    except Exception as exc:  # reported in the 503 detail; the app falls back to geometric meanwhile
        _last_error = f"{type(exc).__name__}: {exc}"
        print(f"[dem_fetch] {_last_error}", file=sys.stderr, flush=True)


def start_background_fetch() -> bool:
    """Start one background download if it is needed and not already running. Returns True if a thread was started."""
    global _thread
    target = target_path()
    if dem_url() is None or target is None or target.is_file():
        return False
    with _lock:
        if _thread is not None and _thread.is_alive():
            return False
        _thread = threading.Thread(target=_run_in_background, name="dem-fetch", daemon=True)
        _thread.start()
        return True


def status() -> str:
    """Short text for a 503 detail: why there is no DEM yet."""
    if _thread is not None and _thread.is_alive():
        return "the DEM is still downloading"
    if _last_error:
        return f"the DEM download failed ({_last_error})"
    return "DEM_PATH is not configured or unavailable on this server"


def main() -> int:
    path = ensure_dem()
    if path is None:
        print("Set DEM_URL (and optionally DEM_PATH) to download the DEM.", file=sys.stderr)
        return 1
    print(f"DEM ready: {path} ({path.stat().st_size:,} bytes)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
