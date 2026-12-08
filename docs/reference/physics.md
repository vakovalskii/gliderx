---
node_type: reference
title: Flight physics
description: "GliderX flight model numbers: cruise and boost speeds, ekranoplan air cushion heights, water contact, mega-boost to 15 000 km/h, hull heating and overheat, folding wings, Mach effects."
service: ship
status: active
updated: 2026-12-08
tags: [ekranoplan, ground-effect, mach, mega-boost, heat, физика, экраноплан, мегафорсаж, перегрев, крылья, скорость, мах]
links:
  implemented_by: [/src/ship/ship.js]
  part_of: [../services/ship/README.md]
generated: { by: claude-code/opus-5-5, at: 2026-12-08T03:00:00Z }
---

# Flight physics

- **Speed**: cruise 70–110 m/s; boost to 560 m/s (2000 km/h); ground effect adds speed low over the surface.
- **Ekranoplan cushion**: target 3 m over land, 10 m over sea, −1.6 m while cutting a crest (W over water).
  Soft water floor at water height + 9 m. Water never brakes the ship except real immersion; a knife-cut
  has a third of the drag and feeds flow. Only wall slams bounce; flat ground just rides up.
- **Mega-boost**: hold boost above 540 m/s for 0.8 s → 4.5 s burst to a random 1950–4150 m/s
  (7 000–15 000 km/h), 14 s cooldown, needs heat < 0.7. Above 600 m/s `main.js` substeps the update
  (~25 m per step) so nothing tunnels through rock.
- **Hull heat** 0..1 (20–1200 °C): heat in = max(0, v − 480)/6000 per s; cooling 0.06 base + 0.12 low over
  water + 0.3 cutting, scaled down at speed. At 1 → overheat: boost locked, mega cancelled; back at < 0.45.
- **Wings** fold with speed (110 → 430 m/s): +2°→+31° sweep, 3°→20° anhedral; tips never cross.
  Agility ×1.45 spread → ×1.05 folded.
- **Mach** = v / 343; shock cone half-angle asin(1/M); vapour cone at M 0.85–1.05; `boom` event crossing M 1.
