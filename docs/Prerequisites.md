# Prerequisites — data and tools to download

Run everything from the project root (the folder that contains `docs/`). Every URL and byte size below was checked on 2026-11-13 with an HTTP HEAD request. All servers reported `Accept-Ranges: bytes`, so interrupted downloads can resume with `curl -C -`.

Disk needed: about 3.1 GB for data. Free space on the project drive was 109 GB when checked.

## 1. Python environment

Python 3.12.3 and numpy 1.26.4 are already installed. `spiceypy`, `rasterio` and `numba` are not.

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install --upgrade pip
pip install spiceypy numpy rasterio numba fastapi uvicorn
```

- Unverified: that prebuilt wheels exist for Python 3.12 for every package above. If `pip` tries to compile something, stop and report the error rather than installing system build tools.
- If `python3 -m venv` fails, the `python3-venv` system package is missing.

## 2. SPICE kernels (about 45 MB)

Used for the global Sun/Earth ephemeris. Frame: `MOON_ME` is defined by `moon_de440_250416.tf` as `MOON_ME_DE440_ME421`, which NAIF says is closely aligned with the DE421 mean-Earth frame used by the LOLA DEMs.

```bash
mkdir -p data/kernels && cd data/kernels
B=https://naif.jpl.nasa.gov/pub/naif/generic_kernels
curl -L -C - -O $B/spk/planets/de440s.bsp
curl -L -C - -O $B/pck/moon_pa_de440_200625.bpc
curl -L -C - -O $B/fk/satellites/moon_de440_250416.tf
curl -L -C - -O $B/fk/satellites/moon_assoc_me.tf
curl -L -C - -O $B/lsk/naif0012.tls
curl -L -C - -O $B/pck/pck00011.tpc
cd ../..
```

| File | Purpose | Bytes |
|---|---|---|
| `de440s.bsp` | planetary and lunar positions (1849–2150) | 32,726,016 |
| `moon_pa_de440_200625.bpc` | lunar orientation (binary PCK) | 12,863,488 |
| `moon_de440_250416.tf` | lunar frame definitions (MOON_PA, MOON_ME) | 19,478 |
| `moon_assoc_me.tf` | makes MOON_ME the Moon's body-fixed frame | 8,468 |
| `naif0012.tls` | leap seconds | 5,257 |
| `pck00011.tpc` | body radii (Sun, Earth) | 131,226 |

Unverified: that `de440s.bsp` can replace the full `de440.bsp` (114 MB). The NAIF example kernel set names `de440.bsp`. Compare the two outputs once before relying on `de440s`.

## 3. Terrain data (LOLA DEMs)

Frame: MOON_ME of DE421, south polar stereographic, X/Y in metres. Reference radius 1737.4 km.

```bash
mkdir -p data/dem && cd data/dem
D=https://pgda.gsfc.nasa.gov/data/LOLA_20mpp
# 80 m: used by the on-demand backend for custom coordinates
curl -L -C - -O $D/LDEM_80S_80MPP_ADJ.TIF
# 20 m: used offline for the curated terrain-aware sites
curl -L -C - -O $D/LDEM_80S_20MPP_ADJ.TIF
cd ../..
```

| File | Resolution | Bytes |
|---|---|---|
| `LDEM_80S_80MPP_ADJ.TIF` | 80 m | 189,158,392 |
| `LDEM_80S_20MPP_ADJ.TIF` | 20 m | 2,696,082,051 |

Optional, only if the 80 m result looks too coarse near a site: `LDEM_80S_40MPP_ADJ.TIF` (716,299,920 bytes), same folder.

Note: all `LDEM_*` files live in the `LOLA_20mpp` folder, including the 40 m and 80 m versions. A path like `LOLA_80mpp/` returns an HTML "Not Found" page with HTTP 200, so always check the downloaded size.

## 4. Validation data (PGDA product 69, polar illumination)

Long-run averages over 18.6 years at 60 m, for 85°S–90°S. These are for comparing our computed illumination and Earth-visibility fractions, not for the app.

```bash
mkdir -p data/validation && cd data/validation
M=https://pgda.gsfc.nasa.gov/data/MoonIllumination
curl -L -C - -O $M/AVGVISIB_85S_060M_201608.TIF
curl -L -C - -O $M/AVGVISIB_85S_060M_201608_EARTH.TIF
cd ../..
```

| File | Contents | Bytes |
|---|---|---|
| `AVGVISIB_85S_060M_201608.TIF` | average Sun visibility | 33,994,464 |
| `AVGVISIB_85S_060M_201608_EARTH.TIF` | average Earth visibility | 24,862,958 |

The `_COG.TIF` variants linked on the product page returned an HTML error page at the data path, so they are not used.

## 5. Check every download

All sizes below must match exactly. A size of 3789 means an HTML error page was saved instead of the file.

```bash
stat -c '%s %n' \
  data/kernels/* data/dem/* data/validation/* | sort -k2
```

Expected: the byte counts in the tables above.

## 6. Not downloaded here

- **Apollo, IM-2 and other site coordinates:** taken from sources recorded in `Part02_Sites.md`.
- **Chang'e-4 coordinates:** still to be sourced and verified.
- **Challenge Resources tab:** could not be read (TLS certificate error in the research environment). Open it in a browser and confirm at least one listed resource is used.
- **JPL Horizons:** used only through its web API for spot checks. The query syntax for a lunar surface site was confirmed in T1.2 (see `Part04_Pipeline.md`).
- **Site04 5 m tile (T1.2):** `https://pgda.gsfc.nasa.gov/data/LOLA_5mpp/Site04/Site04_final_adj_5mpp_surf.tif`, 40,980,806 bytes, saved to `data/dem/` (capital S in `Site04`; see `Part02_Sites.md`).
