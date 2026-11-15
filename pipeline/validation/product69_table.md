# PGDA Product 69 vs CeyNova Comparison (2024–2040 Hourly)

- **Product 69 source:** `AVGVISIB_85S_060M_201608.TIF` (Sun) and `AVGVISIB_85S_060M_201608_EARTH.TIF` (Earth), 60 m resolution, 2009-07-13 to 2013-07-18 span.
- **CeyNova evaluation:** `data/ephemeris/2024.bin..2040.bin` (149,040 UTC hours = 17 calendar years) against `data/horizon/*_medium.json` (20 m LOLA DEM, 2.0 m observer height, 0.25° margin).

| Site | Body | P69 Pixel | P69 3×3 Min–Max | CeyNova Centre | CeyNova Upper Limb | CeyNova Cautious (+0.25°) | CeyNova Optimistic (−0.25°) | Diff (Centre − P69) |
|---|---|---|---|---|---|---|---|---|
| `shackleton_rim` (-89.780°, -156.362°) | Sun | 85.19% (r=2630, c=2484) | 6.26%–85.19% | 80.69% | 86.58% | 75.07% | 91.43% | -4.50 pp |
| `shackleton_rim` (-89.780°, -156.362°) | Earth | 55.03% (r=2630, c=2484) | 29.31%–55.03% | 51.73% | 56.30% | 50.54% | 57.52% | -3.30 pp |
| `peak_near_shackleton` (-88.808°, 123.744°) | Sun | 54.24% (r=2863, c=3030) | 54.24%–85.96% | 83.81% | 87.17% | 80.25% | 90.04% | +29.57 pp |
| `peak_near_shackleton` (-88.808°, 123.744°) | Earth | 54.36% (r=2863, c=3030) | 45.98%–57.05% | 53.12% | 57.73% | 51.91% | 58.96% | -1.24 pp |
| `malapert_massif` (-85.989°, 2.073°) | Sun | 60.44% (r=502, c=2602) | 54.70%–70.29% | 67.06% | 71.27% | 63.23% | 74.47% | +6.62 pp |
| `malapert_massif` (-85.989°, 2.073°) | Earth | 75.78% (r=502, c=2602) | 65.17%–87.60% | 79.94% | 90.31% | 77.99% | 95.25% | +4.16 pp |
| `im2_mons_mouton` (-84.791°, 29.196°) | Sun | 45.10% (r=229, c=3814) | 40.26%–46.89% | 45.05% | 46.79% | 43.72% | 48.18% | -0.06 pp |
| `im2_mons_mouton` (-84.791°, 29.196°) | Earth | 92.08% (r=229, c=3814) | 79.51%–93.12% | 80.96% | 92.91% | 78.92% | 97.28% | -11.12 pp |
