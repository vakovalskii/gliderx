---
node_type: service
title: Render
description: "Renderer and post-processing chain, 60 fps frame cap, dynamic resolution and the quality presets that keep the game light on laptops."
service: render
status: active
updated: 2026-12-08
tags: [рендер, оптимизация, разрешение, кадры]
links:
  documents: [/src/core/renderer.js, /src/core/config.js, /src/main.js]
  relates_to: [../../decisions/fps-cap-60.md]
generated: { by: claude-code/opus-5-5, at: 2026-12-08T03:00:00Z }
---

# Render

- Post chain: sanitize (NaN guard) → bloom at 1/3 resolution → ACES output → grade (flow tint, lens
  wetness, radial speed blur; mega-boost pushes the blur hard). MSAA 2× on the half-float target.
- **Frame cap** 60 fps by default (`?fps=120`, `?fps=0` uncapped) — [decision](../../decisions/fps-cap-60.md).
- **Dynamic resolution**: auto DPR up to 1.5; below 88% of the cap it drops, above 97% climbs back.
- Quality: `?q=low|high`; the boot gate sets low on weak hardware. Hull reflection probe updates every 4th frame.
