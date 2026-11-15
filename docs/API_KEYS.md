# API keys, accounts and environment variables

**Summary: no NASA data source in this plan needs an API key.** Everything is a public download or a public web page. The only secrets are hosting and AI-tool credentials, and they are personal to each team member.

## 1. Data sources (no key needed)

| Source | Used for | Access | Key? |
|---|---|---|---|
| NAIF SPICE kernels (`naif.jpl.nasa.gov`) | Ephemeris | Plain HTTPS download (`Prerequisites.md`) | No |
| PGDA LOLA DEMs and illumination (`pgda.gsfc.nasa.gov`) | Terrain, validation | Plain HTTPS download, range requests supported | No |
| JPL Horizons API (`ssd.jpl.nasa.gov/api/horizons.api`) | Validation | Public HTTP API | No (confirmed on first call in T1.2) |
| Quickmap, Moon Trek | Visual cross-checks | Browser only | No |
| LROC pages, NSSDC tables | Site coordinates | Public pages | No |
| `api.nasa.gov` key | Not used | | Not needed |

Be polite to public servers: download each file once, keep it in `data/`, and do not hammer Horizons (batch and cache the two validation timestamps per site).

## 2. Accounts and tokens

| Account | Needed for | Secret to store | Notes |
|---|---|---|---|
| **GitHub** | Repository, pull requests | Each person's own login or SSH key | Add all four people. No shared token. |
| **Vercel** | Frontend hosting and preview URLs | None if deployed through the GitHub integration | `VERCEL_TOKEN` only if someone deploys from the command line. Avoid; use the integration. |
| **Render** | Backend hosting | None if deployed through the GitHub integration | `RENDER_API_KEY` only for scripted deploys. Not needed. |
| **Anthropic** | AI coding agent (Claude) | `ANTHROPIC_API_KEY`, only if an agent uses the API | Personal; never shared. |
| **Google (Gemini)** | AI coding agent (shader work) | `GEMINI_API_KEY`, only if used through the API | Personal; never shared. |
| **Other AI tools** (Codex, Copilot, ...) | Optional | Their own keys | Record the tool in commit trailers (`PHASES.md`). |

Free-tier limits for Render and Vercel are **unverified** for 2026. Check them when creating the accounts.

## 3. Environment variables

### Backend (set in Render's dashboard, never committed)

| Variable | Example | Purpose |
|---|---|---|
| `DEM_PATH` | `/app/dem/LDEM_80S_80MPP_ADJ.TIF` | Path to the DEM on the server (set by `backend/Dockerfile`; leave unset in Render's dashboard so the image's value is used) |
| `DEM_URL` | `https://pgda.gsfc.nasa.gov/data/LOLA_20mpp/LDEM_80S_80MPP_ADJ.TIF` | Where to download the DEM if it is not at `DEM_PATH` (build time in the Dockerfile, else in the background at start; `backend/dem_fetch.py`) |
| `DEM_BYTES` | `189158392` | Expected DEM size; a download of any other size is refused (`docs/Prerequisites.md` section 3) |
| `ALLOWED_ORIGINS` | `https://ceynova-nasa-apps-web.vercel.app,http://localhost:5173` | CORS allow-list (the deployed app's real domain; `ceynova.vercel.app` is an unrelated site) |
| `PORT` | `8000` | Set by Render |
| `MAX_RANGE_KM` | `150` | Upper limit for requests |
| `CACHE_SIZE` | `512` | LRU entries |

### Frontend (Vite; **public**, bundled into the page, so never put a secret here)

| Variable | Example | Purpose |
|---|---|---|
| `VITE_BACKEND_URL` | `https://ceynova-nasa-apps.onrender.com` | Horizon service (the deployed backend) |
| `VITE_DATA_BASE_URL` | `/data` | Declared but not read by the app at present: `web/vite.config.ts` serves `ephemeris/`, `horizon/` and `sites.json` at the site root (`<base>`), e.g. `https://ceynova-nasa-apps-web.vercel.app/sites.json` |

### Local development
- Copy `.env.example` to `.env`. `.env` is in `.gitignore`.
- `.env.example` lists every variable above with placeholder values and is committed.

## 4. Rules

1. **Never commit a secret.** If one is committed by accident, revoke it immediately (rewriting git history does not remove it from copies).
2. Variables beginning `VITE_` are visible to anyone who opens the site.
3. AI agents must not be given other people's keys, and must not print keys into logs, commit messages or pull requests.
4. The backend must not expose the DEM file itself, only computed profiles.
5. If a free hosting plan sleeps (Render does after idle time), hit `/health` a few minutes before the demo.
