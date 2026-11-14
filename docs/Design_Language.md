# CeyNova — Design Language

Source: the Praxis "IGNITION" page (https://praxis-logo.vercel.app/), which is the team's chosen reference.
Everything under **Observed** was read directly from that page's source. Everything under **Adaptation** is a proposal for CeyNova and is not final.

## 1. Observed (from the reference)

### Palette
| Token | Value | Use |
|---|---|---|
| `--bg` | `#000` | page background, pure black |
| `--text` | `#F2F2F2` | primary text |
| `--muted` | `#8E8E93` | secondary text |
| `--red` | `#C1121F` | the single accent colour (Praxis brand) |
| faint HUD text | `rgba(255,255,255,.26–.30)` | meta and hint lines |
| loading text | `#555` | pre-load screen |

One accent colour only. Everything else is black, white and grey.

### Typography
- **Inter** (weights 200, 300, 400, 500) for display and body.
- **JetBrains Mono** (400) for all HUD, meta, hint and status text.
- Wordmark: weight 200, `clamp(26px, 4.2vw, 76px)`, very wide tracking (`.5em` to `.62em`).
- HUD text: 9–13px, uppercase, tracking `.24em` to `.4em`, low opacity.

### Layout and chrome
- Full-bleed canvas; the UI floats over it with `pointer-events: none` on the frame.
- Title block anchored bottom-left (`left 5.2%`, `bottom 9%`). The 3D subject sits right of centre to leave that corner free.
- Meta block top-right, hint line bottom-centre, status counter bottom-right.
- A short accent tick (66 × 5 px) above the title.
- Optional letterbox bars (`--bar`) for a cinematic frame.
- Hide-UI toggle (`H`) removes all chrome.
- Mobile (`max-width: 640px`): meta block is hidden and wordmark tracking tightens.

### Motion
- Easing: `cubic-bezier(.16, 1, .3, 1)` (fast start, long soft settle) for transforms.
- Reveals are slow and staggered: tick scales in over ~1.1s, title fades in with blur-to-sharp over ~1.6–1.8s, tracking relaxes over ~2.6s, secondary lines arrive ~1s later.
- Loading screen is black with a single mono word, fading out over 1.2s.
- Nothing snaps. Everything arrives by opacity, blur and transform together.

### Rendering and lighting
- Raw **WebGL2**, single HTML file, no libraries.
- Studio-style lighting built from **rectangular area lights** (key light, cool rim light, large front softbox), plus coloured accent lights.
- Hard, high-contrast shading against a near-black environment.
- **Progressive accumulation** (samples per pixel), so a still refines to high quality.
- **Bloom** (downsample/upsample chain), light **streaks**, warm **halation**, **ACES** tone-mapping, **dither and film grain**.
- Volumetric fog lit by the lights.
- Interaction: drag to orbit; `Space` renders a high-quality still; `R` replays the intro; `F` fullscreen; `H` hides the UI.
- URL query parameters override quality settings, which is useful for test and low-power devices.

## 2. Adaptation for CeyNova (proposed, not final)

- **Keep:** pure-black void, the grey/white text scale, Inter + JetBrains Mono, wide-tracked thin wordmark, mono uppercase HUD labels, slow blur-to-sharp reveals with the same easing, hide-UI toggle, hard light with bloom and grain.
- **Accent colour: decided.** CeyNova uses the Praxis palette unchanged, including the red accent `#C1121F`. The only deliberate difference is that white is more visible (see the legibility rule below). The red is reserved for alerts and the time-remaining chip (Part 7).
- **Data encoding needs colour.** Sun visible, Earth visible, and both visible need to be distinguishable on black without breaking the one-accent rule. Define a small data palette separate from the brand accent, and check it for colour-blind legibility.
- **Lighting is real data, not studio lights.** The reference lights a logo with invented softboxes. In CeyNova the key light is the Sun at its computed direction. Hard shadows and a black sky are physically correct on the Moon, so the style and the science agree.
- **Accumulation is a still-image technique.** The live scrubbing view needs a cheaper path. Keep the progressive "render still" idea as an optional high-quality capture mode.
- **Phones:** use the same query-parameter quality override idea, plus automatic dynamic resolution scaling.
- **More visible white (the one deliberate change).** The reference HUD text is very faint (about 26–30% white, roughly 2:1 contrast on black). CeyNova raises it. Proposed starting values, to be adjusted on screen:

  | Use | Reference | CeyNova |
  |---|---|---|
  | Primary text | `#F2F2F2` | `#FFFFFF` |
  | Secondary text | `#8E8E93` | `#B8B8BD` |
  | Data labels, readouts, axis text | 26–30% white | at least 78% white |
  | HUD hints and meta lines | 26–30% white | at least 62% white (about 7.8:1 on black) |
  | Purely decorative marks | 26–30% white | may stay at about 30% |

  Any text a user must read to make a decision is never below the 62% level.
