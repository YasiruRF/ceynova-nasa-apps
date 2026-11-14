# web/src/gl/CLAUDE.md — renderer and shaders (WebGL2)

Read the root `CLAUDE.md` and `web/CLAUDE.md` first. Governing documents: `docs/CONTRACTS.md` section 8 (the shader and scene contract, **follow it exactly**), `docs/Design_Language.md`, `docs/Part01_Product_Shape.md`, `docs/Part07_Visualisations.md`. Owner: P4. Shader code from AI tools (Claude, Gemini) must be listed in the pull request and in the `AI-Assisted:` trailers.

## Rules

1. **Raw WebGL2 only.** GLSL ES 3.00 (`#version 300 es`). No three.js, no WebGL libraries. Always set `precision` explicitly.
2. **Use the contract's names and units verbatim:** `uSunDir`, `uEarthPosKm`, `uSunAngRad`, `uEarthAngRad`, `uSiteUp`, `uSiteEast`, `uSiteNorth`, `uMarginDeg`, `uExag`, `uResolution`, `uTimeS`, and the `RG16F` horizon texture (R = elevation in degrees, G = valid). Do not rename or repurpose them. If you need a new uniform, that is a contract change: stop and ask.
3. **World frame is `MOON_ME`.** The Moon is fixed; the Sun and Earth move. Azimuth 0 is north, 90 is east. Texel `i` of the horizon texture is azimuth `i * 0.5°`, sampled at `u = (az / 0.5 + 0.5) / 720`.
4. **The renderer never decides visibility.** It draws values computed by `src/core`. Lighting and shadows are illustrative; the numbers are the truth. Never compute clear, marginal or blocked in a shader except to draw the already-defined margin band.
5. **No data from nowhere.** Where `valid` is 0 draw the hatched no-data band, never a flat horizon. Geometric sites draw a flat horizon labelled geometric. Mock clocks and mock data must be labelled mock on screen and are never shown as real before gate G1 (T1.2) passes.
6. **System scale is to scale** (changed on the team lead's instruction from "not to scale"). The Moon and Earth are drawn at their real size and distance and only the camera moves; the Sun is too far to fit in the frame, so the scene says so in a visible label.
7. **Colour pipeline:** work in linear light, ACES tone mapping in the final pass, sRGB output. HUD text is DOM, not canvas, and uses the white levels in the design language.
8. **Phone rules:** cap device pixel ratio (start at 2), use dynamic resolution scaling, render only when something changed, pause when the tab is hidden. Bloom runs at half resolution with an `RGBA8` fallback when float render targets are unavailable. No desktop-only extensions without a fallback.
9. **Check extensions at runtime:** `EXT_color_buffer_float`, `EXT_color_buffer_half_float`, `OES_texture_float_linear`. Never assume them. If WebGL2 is missing, show the notice and leave the 2D app working.
10. **Test on a real device.** A screenshot from one desktop is not proof. Record device, browser and frame rate in the pull request. Real-phone testing is task T6.3.
11. **Keep shaders readable:** one purpose per shader, comments stating units, no copied code of unknown licence. If you adapt public code, name the source in the commit body.
12. **Camera continuity:** the Sun direction must never jump during the system → Moon → site transitions.

## Done checklist for any shader change

- Runs on desktop and a real phone, with frame rate noted.
- Contract names and units unchanged.
- No numbers computed that `src/core` should compute.
- Fallbacks exercised (no float targets, no WebGL2).
- Screenshot or recording attached to the pull request.
