---
node_type: service
title: Ship
description: "The glider itself: mirror hull model with folding wings, shock and vapour cones, and all flight physics — cushion, boost, mega-boost, heat, collisions."
service: ship
status: active
updated: 2026-12-08
tags: [корабль, управление, камера, крылья]
links:
  documents: [/src/ship/ship.js, /src/game/input.js, /src/game/camera.js, /src/game/autopilot.js]
  depends_on: [../../reference/physics.md]
generated: { by: claude-code/opus-5-5, at: 2026-12-08T03:00:00Z }
---

# Ship

`src/ship/ship.js` owns the model and the physics; numbers are in [physics](../../reference/physics.md).

- **Model**: mirror `MeshBasicMaterial` with the env probe (cheap, no PMREM); hull heat glow injected with
  `onBeforeCompile` (`uHeat`). Wings hang on pivots and fold with speed (`updateWings`); wingtip trails
  follow the folded tips.
- **Input** (`src/game/input.js`): W nose down / S nose up (aircraft style), Space boost, Shift lift,
  A/D turn, Q/E strafe, Z/X roll; mouse is a stick. `I` inverts pitch.
- **Camera** (`src/game/camera.js`): rides along with the ship delta (no lag at Mach), smoothed floor so it
  doesn't shudder low over waves, low-frequency shake instead of white jitter.
- Events read by `main.js`: `boom`, `megaEvent`, `overheatEvent`, `waveHit` (OR-ed over substeps).
