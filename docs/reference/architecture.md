---
node_type: reference
title: Architecture — module map
description: "Which source file owns what in GliderX: boot, composition root, core, world, ship, effects, game, life, UI and audio modules."
service: _platform
status: active
updated: 2026-12-08
tags: [модули, архитектура, файлы]
links:
  documents: [/src]
  relates_to: [../services/ship/README.md, ../services/world/README.md, ../services/audio/README.md, ../services/render/README.md, ../services/ui/README.md]
generated: { by: claude-code/opus-5-5, at: 2026-12-08T03:00:00Z }
---

# Architecture — module map

`index.html` → `src/boot.js` (hardware gate) → dynamic `import('./main.js')` (composition root, frame loop).

| File | Owns |
| --- | --- |
| `src/main.js` | creates everything; frame loop (60 fps cap); substepped ship update; reflection probe; HUD/audio wiring |
| `src/core/config.js` | URL flags (`q`, `dpr`, `fps`, `prof`, `invert`), `QUALITY`, `MAX_DPR`, `FPS_CAP`, `clamp`/`damp` |
| `src/core/renderer.js` | renderer, post chain, dynamic DPR |
| `src/core/glsl.js`, `shared.js` | shared GLSL (fog) and uniforms |
| `src/world/world.js` | the world function: height, canyons, gorges, colours, analytic swell, water height |
| `src/world/noise.js` | seeded simplex noise |
| `src/world/terrain.js`, `terrainWorker.js` | streamed LOD terrain built in workers, rock/sand shader |
| `src/world/water.js` | sea surface shader and bow/wake/Mach footprint |
| `src/world/ocean/*` | vendored Ultra-Water FFT ocean (MIT) |
| `src/world/depthmap.js` | terrain height + wave scale map shared by CPU and GPU |
| `src/world/sky.js`, `clouds.js`, `supernova.js`, `rogue.js` | sky and sun, cloud layer, black-hole event, rogue waves |
| `src/ship/ship.js` | glider model and all flight physics |
| `src/fx/effects.js`, `particles.js`, `trails.js` | spray / rooster tail / dust, GPU streak particles, wingtip trails |
| `src/game/camera.js`, `input.js`, `autopilot.js`, `spawn.js` | chase camera, controls, autopilot, start position |
| `src/life/birds.js`, `underwater.js` | bird flocks, kelp and jellyfish |
| `src/ui/hud.js`, `minimap.js` | HUD and minimap |
| `src/audio/*` | see [audio](../services/audio/README.md) |
