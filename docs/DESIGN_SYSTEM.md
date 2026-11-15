# CeyNova design system (refined, not replaced)

Source of truth: `web/src/ui/tokens.css`. The redesign adds no new colours, fonts or radii.

## Tokens in use
- Surfaces: `--bg` black, `--surface`, `--surface-elevated`, `--border`.
- Text: `--text-primary`, `--text-secondary`, `--text-data`, `--text-hud` (readable levels), `--text-decorative` (decoration only).
- Colour meaning (never decoration): `--data-sun` amber = Sun; `--data-earth` blue = Earth; `--data-both` white = both; `--data-blocked` grey = blocked; `--accent-red` = current/active and alerts.
- Type: Inter for text, JetBrains Mono for coordinates, times, telemetry and HUD labels (uppercase, tracked).
- Motion: `--ease-praxis`; durations 0.25 s (hover), 0.3 s (press), 0.8 s (reveal). Every animation is state feedback or a transition; all honour `prefers-reduced-motion`.
- Shape: 4 px controls, 6 px panels, single system.

## Components added
| Component | Role | States |
|---|---|---|
| `ShellNav` | Explore / Evaluate / Compare + More | current (red underline), hover, focus-visible, menu open |
| `EvaluateFlow` | 3-step guided panel | step current/done/disabled, loading ("Computing intervals"), empty, caveat, terrain note |
| Slim `TimeControls` | play + scrubber, options on demand | collapsed, expanded, message auto-opens |
| `capabilities.ts` | status registry for honest placeholders | seven statuses |

## Rules
- Never convey state by colour alone: tabs use underline + `aria-current`; steps show a number and text; outcomes keep text.
- Contrast: use the white levels above (see `ui/CONTRAST.md`).
- Touch targets: 40-48 px on phones.
- Mock data is labelled with `MockBadge`; derived/NASA values carry `SourceTag`.
- Breakpoint: 640 px (phone), panels become a bottom sheet.
