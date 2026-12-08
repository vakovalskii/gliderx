---
node_type: service
title: UI
description: "Boot hardware gate that blocks phones and weak browsers, title screen with minimum requirements and credits, flight HUD with speed, Mach, altitude and hull temperature."
service: ui
status: active
updated: 2026-12-08
tags: [требования, железо, телефон, интерфейс, старт]
links:
  documents: [/src/boot.js, /src/ui/hud.js, /src/ui/minimap.js, /index.html, /public/credits.html]
generated: { by: claude-code/opus-5-5, at: 2026-12-08T03:00:00Z }
---

# UI

- **Boot gate** (`boot.js`, loaded by `index.html` before `main.js`): blocks phones/tablets (iPadOS too),
  missing WebGL 2, software rendering, no float render targets; weak GPU / <4 threads / <4 GB → low
  quality. Shows the verdict, the player's GPU and the minimum requirements on the title screen.
- **HUD** (`hud.js`): km/h and Mach, altitude over water or ground, flow bar, hull temperature bar
  (blinks on overheat), toasts for sonic boom, mega-boost, overheat.
- Title links: credits (`/credits.html` renders `THIRD_PARTY_NOTICES.md`), music picker, source code.
