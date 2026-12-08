---
node_type: service
title: Audio
description: "Game sound: engine from recorded loops with pitch on airspeed, afterburner roar on boost, water and sand from real recordings by hull state, music playlist."
service: audio
status: active
updated: 2026-12-08
tags: [звук, двигатель, форсаж, вода, песок, музыка]
links:
  documents: [/src/audio/audio.js, /src/audio/glider.js, /src/audio/watersfx.js, /src/audio/mix.js, /public/tracks.html]
  relates_to: [../../reference/assets.md, ../../ops/gotcha-webaudio-makeup-gain.md]
generated: { by: claude-code/opus-5-5, at: 2026-12-08T03:00:00Z }
---

# Audio

- `audio.js` owns the AudioContext and the master chain: bass cut → lowpass (underwater) → compressor →
  limiter (−6 dB) → output trim 0.7. See the [makeup-gain gotcha](../../ops/gotcha-webaudio-makeup-gain.md).
- **Engine** (`glider.js`): core (ship engine bed), whine (pitch glides toward airspeed with 0.6 s lag —
  the drawn-out sci-fi howl), body, low, idle, and a real afterburner take-off **roar** on boost; the
  last stretch to 2000 km/h audibly strains; mega-boost opens everything up. Removed by ear: a bubbly
  "circular turbine" loop and a cartoon power-up sweep.
- **Water and sand** (`watersfx.js`): cushion sizzle, rooster tail, churn, drops on the hull (wet envelope),
  crest slaps and cut impacts; over land low — hail-on-car grit, sand hiss, dust storm, grit bursts.
- **Music**: playlist from `public/music`, filtered by `/tracks.html` picks (`razlom.music.enabled`),
  default opener Exploration Theme.
