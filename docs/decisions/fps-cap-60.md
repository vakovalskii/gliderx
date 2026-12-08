---
node_type: decision
title: 60 fps cap by default
description: "Decision to cap GliderX at 60 fps with auto resolution up to 1.5 and 2x MSAA, because the game kept a 120 Hz laptop GPU at full load and heated it."
service: render
status: active
updated: 2026-12-08
tags: [нагрев, ноутбук, кадры, производительность, оптимизация]
links:
  implemented_by: [/src/main.js, /src/core/config.js, /src/core/renderer.js]
generated: { by: claude-code/opus-5-5, at: 2026-12-08T03:00:00Z }
---

# 60 fps cap by default

**Context**: on a 120 Hz MacBook the game rendered 120 fps and the dynamic resolution *raised* DPR whenever
there was headroom — the GPU was always at its limit and the laptop heated up.

**Decision**: skip vsyncs to hold 60 fps (`FPS_CAP`, `?fps=` overrides); auto DPR max 1.5 (was 2.0);
MSAA 2× (was 4×); minimap redraw at 20 Hz; dynamic resolution targets follow the cap.

**Consequences**: roughly half the GPU work; 120 fps is one flag away for those who want it.
