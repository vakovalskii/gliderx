---
node_type: gotcha
title: "Gotcha: background tabs"
description: "Frame rate and profiler numbers are meaningless in a background browser tab because requestAnimationFrame stops; measure only in a visible tab."
service: ops
status: active
updated: 2026-12-08
tags: [фоновая вкладка, замер, headless]
links:
  relates_to: [run-and-profile.md]
generated: { by: claude-code/opus-5-5, at: 2026-12-08T03:00:00Z }
---

# Gotcha: background tabs

`requestAnimationFrame` pauses in background tabs, so fps and `window.__prof` freeze or drift. Measure in
a visible tab you own; never navigate the tab the player is using. A leftover headless Chrome running the
game burned 150–230% CPU and heated the laptop — close test browsers right after measuring.
