---
node_type: service
title: World
description: "Terrain, canyon rifts and gorges, FFT ocean with analytic swell, sky, clouds, rogue waves and life — one deterministic world shared by every player."
service: world
status: active
updated: 2026-12-08
tags: [мир, генерация, рельеф, каньоны, океан, волны]
links:
  documents: [/src/world/world.js, /src/world/terrain.js, /src/world/water.js, /src/world/ocean/OceanSim.js, /src/world/depthmap.js]
generated: { by: claude-code/opus-5-5, at: 2026-12-08T03:00:00Z }
---

# World

- **Same world for everyone**: `world.js` uses fixed noise seeds (1337, 4242, 777, 9001); each browser
  builds it locally, so canyons match to the metre. "генерация мира" on the title is that local build.
- **Terrain** (`terrain.js` + `terrainWorker.js`): streamed LOD chunks built in workers; low plains with
  wide dramatic gorges in places (gorge mask widens canyons ×1.6 and deepens them).
- **Ocean**: vendored Ultra-Water Tessendorf FFT (MIT), 4 cascades 600/85/12/2.1 m; waves longer than 70 m
  are cut (`uMinK`) and owned by the analytic swell in `world.js`, which CPU physics also uses.
  `depthmap.js` shares terrain height and wave scale between CPU and GPU.
- **Water shader** (`water.js`): bow wave and trough, Mach footprint on the surface, wake, Jacobian foam.
- Sky event: a black hole devouring a supernova (`supernova.js`); rogue giant waves (`rogue.js`).
