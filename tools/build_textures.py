"""Build the web textures for the sphere shaders (task T4.1).

Reads NASA source images that were downloaded by hand (they are not committed)
and writes small web-sized JPEG files to web/public/textures/.

Sources (all NASA, public domain; credit lines are in web/public/textures/CREDITS.md):
  lroc_color_poles_4k.tif   CGI Moon Kit colour map, NASA SVS 4720, centred on 0 deg longitude
  ldem_16_uint.tif          CGI Moon Kit elevation, NASA SVS 4720: unsigned 16-bit,
                            half-metres relative to a radius of 1 727 400 m
  world.topo.bathy.200412.3x5400x2700.jpg   Blue Marble Next Generation, December
  BlackMarble_2016_01deg.jpg                Black Marble 2016 night lights

Usage:
  python tools/build_textures.py <folder with the four source files>

Needs numpy and rasterio (already in the pipeline environment) and ImageMagick
`convert` for the JPEG encoding.
"""

from __future__ import annotations

import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
import rasterio
from rasterio.enums import Resampling

OUT = Path(__file__).resolve().parent.parent / "web" / "public" / "textures"

LDEM_BASE_RADIUS_M = 1_727_400.0  # NASA SVS 4720: the uint map is relative to this radius
LDEM_UNIT_M = 0.5  # NASA SVS 4720: half-metres
SLOPE_MAX = 1.0  # encoded slope range is -1..1 (rise over run), which is 45 degrees


def encode_slope(slope: np.ndarray) -> np.ndarray:
    """Square-root companding so gentle slopes keep precision in 8 bits.

    The shader decodes with: s = (2v - 1); slope = sign(s) * s * s * SLOPE_MAX.
    """
    s = np.clip(slope / SLOPE_MAX, -1.0, 1.0)
    return np.sign(s) * np.sqrt(np.abs(s))


def moon_slopes(elev_path: Path, width: int, height: int) -> np.ndarray:
    """Return an (height, width, 3) uint8 image: R = east slope, G = north slope, B = 128.

    Slopes are true rise over run in metres per metre, from the NASA elevation map.
    """
    with rasterio.open(elev_path) as src:
        raw = src.read(1, out_shape=(height, width), resampling=Resampling.cubic).astype(np.float64)
    radius_m = LDEM_BASE_RADIUS_M + LDEM_UNIT_M * raw

    d_lon = 2.0 * np.pi / width
    d_lat = np.pi / height
    # Row 0 is the north edge. Pixel centres sit half a pixel inside.
    lat = (np.pi / 2.0) - (np.arange(height) + 0.5) * d_lat
    # Near the poles the east-west pixel spacing shrinks to nothing; limit it so the
    # slope stays finite. This only affects the last few rows.
    cos_lat = np.maximum(np.cos(lat), 0.02)[:, None]

    east = (np.roll(radius_m, -1, axis=1) - np.roll(radius_m, 1, axis=1)) / (2.0 * radius_m * cos_lat * d_lon)
    north = np.empty_like(radius_m)
    north[1:-1] = (radius_m[:-2] - radius_m[2:]) / (2.0 * radius_m[1:-1] * d_lat)
    north[0] = north[1]
    north[-1] = north[-2]

    img = np.empty((height, width, 3), dtype=np.uint8)
    img[..., 0] = np.round((encode_slope(east) * 0.5 + 0.5) * 255.0)
    img[..., 1] = np.round((encode_slope(north) * 0.5 + 0.5) * 255.0)
    img[..., 2] = 128
    return img


def convert(src: Path, dst: Path, size: str, quality: int) -> None:
    subprocess.run(
        [
            "convert", str(src),
            "-resize", f"{size}!",
            "-sampling-factor", "4:4:4",
            "-strip",
            "-quality", str(quality),
            str(dst),
        ],
        check=True,
    )


def main() -> int:
    if len(sys.argv) != 2:
        print(__doc__)
        return 2
    src = Path(sys.argv[1])
    OUT.mkdir(parents=True, exist_ok=True)

    convert(src / "lroc_color_poles_4k.tif", OUT / "moon_color_4k.jpg", "4096x2048", 86)
    convert(src / "world.topo.bathy.200412.3x5400x2700.jpg", OUT / "earth_day_4k.jpg", "4096x2048", 84)
    convert(src / "BlackMarble_2016_01deg.jpg", OUT / "earth_night_2k.jpg", "2048x1024", 82)

    slopes = moon_slopes(src / "ldem_16_uint.tif", 4096, 2048)
    with tempfile.TemporaryDirectory() as tmp:
        png = Path(tmp) / "slopes.png"
        with rasterio.open(
            png, "w", driver="PNG", width=slopes.shape[1], height=slopes.shape[0], count=3, dtype="uint8"
        ) as dst:
            dst.write(np.moveaxis(slopes, 2, 0))
        convert(png, OUT / "moon_slope_4k.jpg", "4096x2048", 74)

    for f in sorted(OUT.glob("*.jpg")):
        print(f"{f.name}: {f.stat().st_size:,} bytes")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
