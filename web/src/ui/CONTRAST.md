# CeyNova Contrast & Colour-Vision Check (`T0.4`)

Reference background: `--bg` (`#000000`, relative luminance `0.0000`).

## Contrast Table (WCAG 2.1)

| Token | Value | Use | White % / Luminance | Contrast on `#000000` | Rule check |
|---|---|---|---|---|---|
| `--text-primary` | `#ffffff` | Headings, primary readouts | 100% | `21.00:1` | Passes AAA |
| `--text-secondary` | `#b8b8bd` | Secondary descriptions | ~72% | `10.63:1` | Passes AAA (≥ 62%) |
| `--text-data` | `rgba(255,255,255,0.84)` | Data labels, axis text, readouts | 84% | `14.45:1` | Passes AAA (≥ 78% required) |
| `--text-hud` | `rgba(255,255,255,0.66)` | HUD hints, meta lines | 66% | `8.83:1` | Passes AAA (≥ 62% required) |
| `--text-decorative` | `rgba(255,255,255,0.30)` | Decorative marks only | 30% | `1.97:1` | Never used for readable text |
| `--accent-red` | `#c1121f` | Alerts, time-remaining chip | — | `3.37:1` | UI/large accent; pair with `#ffffff` text (`6.22:1`) |
| `--data-sun` | `#f59e0b` | Sun visible | — | `9.78:1` | Passes AAA |
| `--data-earth` | `#38bdf8` | Earth visible | — | `9.80:1` | Passes AAA |
| `--data-both` | `#ffffff` | Both Sun and Earth visible | 100% | `21.00:1` | Passes AAA |
| `--data-blocked` | `#3a3a40` | Blocked region fill | — | `1.86:1` | Non-text region fill; paired with text/labels |

## Colour-Vision Deficiency (CVD) Check

- **Protanopia / Deuteranopia (red–green):** `--data-sun` (`#f59e0b`) shifts toward warm yellow-ochre and `--data-earth` (`#38bdf8`) shifts toward cool blue. They sit on opposite sides of the yellow–blue axis and stay distinct from `--data-both` (`#ffffff`) and `--data-blocked` (`#3a3a40`).
- **Tritanopia (blue–yellow):** `--data-sun` (`#f59e0b`) shifts toward warm orange-pink while `--data-earth` (`#38bdf8`) shifts toward teal-cyan, keeping hue and brightness separation.
- **Redundancy rule (`Part07_Visualisations.md`):** Marginal intervals are always rendered with diagonal hatching in the body's colour, and every chart has a text summary and data-table toggle so state never depends on colour alone.
