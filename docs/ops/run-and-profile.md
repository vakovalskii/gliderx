---
node_type: runbook
title: Run and profile
description: "How to start the GliderX dev server, build, use URL flags for quality, resolution and frame cap, and read the per-stage frame profiler."
service: ops
status: active
updated: 2026-12-08
tags: [запуск, профайлер, замер, флаги]
links:
  documents: [/package.json, /src/core/config.js, /src/main.js]
  relates_to: [gotcha-background-tab.md]
generated: { by: claude-code/opus-5-5, at: 2026-12-08T03:00:00Z }
---

# Run and profile

```bash
npm install && npm run dev      # http://127.0.0.1:5180
npm run build                   # dist/
```
Flags: `?q=low|high`, `?dpr=1.0`, `?fps=120|0`, `?invert`, `?prof`, `?nopost`.
Profiler: open `/?prof&fps=0`, wait ~10 s in flight, read `window.__prof` (smoothed ms per stage:
terrain, ship, oceanFFT, fx, birds, probe, audio+hud, render, minimap). On an M5 Max CPU work is
~1.2 ms/frame — the cost is GPU. Measure in a foreground tab ([gotcha](gotcha-background-tab.md)) and close
headless browsers afterwards.
