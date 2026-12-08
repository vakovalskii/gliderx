---
node_type: index
title: GliderX knowledge base
---

# GliderX knowledge base

Master index. Model and vocabularies: [ontology.md](ontology.md).

## Subsystems (`services/`)
- [Ship](services/ship/README.md) — the glider model and all flight physics
- [World](services/world/README.md) — terrain, ocean, sky, life
- [Audio](services/audio/README.md) — engine, water and sand from recordings, music
- [Render](services/render/README.md) — renderer, post chain, frame cap, dynamic resolution
- [UI](services/ui/README.md) — boot hardware gate, title screen, HUD, minimap

## Reference
- [Architecture](reference/architecture.md) — module map: which file owns what
- [Flight physics](reference/physics.md) — speeds, cushion, mega-boost, heat, wings, Mach
- [Assets and licenses](reference/assets.md) — where audio lives and the license rules

## Ops
- [Run and profile](ops/run-and-profile.md) — dev server, build, URL flags, profiler
- [Deploy](ops/deploy.md) — atomic static release to the game server, rollback
- [Make the social video](ops/social-video.md) — recordings → music-free stems → beat-cut 16:9 / 9:16
- [Gotcha: WebAudio compressor makeup gain](ops/gotcha-webaudio-makeup-gain.md) — why the game clipped at +0.9 dBFS
- [Gotcha: background tabs](ops/gotcha-background-tab.md) — rAF stops, measurements lie

## Decisions
- [60 fps cap by default](decisions/fps-cap-60.md) — the game was heating laptops at 120 Hz
- [Subtract the game music for edits](decisions/music-subtraction.md) — continuous music bed instead of jumps

## Reports
- [2026-12-08 social cut](reports/2026-12-08-social-cut.md) — edit list, markup and sound checks of the first video

## Plans
- [Backlog](plans/backlog.md) — what is open
