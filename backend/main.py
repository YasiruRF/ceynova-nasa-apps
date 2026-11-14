"""CeyNova horizon service.

STUB (task T1.7, part 1 of 3): only GET /health exists so the deployment can be tested.
The real GET /horizon (docs/CONTRACTS.md section 5) arrives when the horizon engine (T1.5) is done.
Until then, /horizon is intentionally not defined: the frontend treats any non-200 reply as
"terrain data unavailable" and shows a geometric result labelled as such.
"""
import os
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware


def allowed_origins() -> list[str]:
    """Comma-separated ALLOWED_ORIGINS (docs/API_KEYS.md). Defaults to local development only."""
    raw = os.environ.get("ALLOWED_ORIGINS", "http://localhost:5173")
    return [o.strip().rstrip("/") for o in raw.split(",") if o.strip()]


def dem_name() -> str | None:
    """Product name of the DEM if DEM_PATH points at a file, else None."""
    path = os.environ.get("DEM_PATH")
    if path and Path(path).is_file():
        return Path(path).stem
    return None


app = FastAPI(title="CeyNova horizon service")

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins(),
    allow_methods=["GET"],
    allow_headers=[],
)


@app.get("/health")
def health() -> dict:
    """Cheap on purpose, so a pre-demo ping to wake a sleeping free instance is quick."""
    return {"status": "ok", "dem": dem_name()}
