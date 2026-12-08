---
node_type: gotcha
title: "Gotcha: WebAudio compressor makeup gain"
description: "Why the game audio clipped at +0.9 dBFS despite a limiter: DynamicsCompressorNode adds automatic makeup gain; limit lower and trim the output."
service: audio
status: active
updated: 2026-12-08
tags: [хрип, перегруз, клиппинг, громкость, лимитер]
links:
  documents: [/src/audio/audio.js]
generated: { by: claude-code/opus-5-5, at: 2026-12-08T03:00:00Z }
---

# Gotcha: WebAudio compressor makeup gain

**Symptom**: a screen recording of the game peaked at +0.9 dBFS (audible crackle) although the master
chain ended in a limiter at −2 dB.

**Cause**: `DynamicsCompressorNode` applies automatic makeup gain, so the "limiter" raises the level
again after limiting; a 3 ms attack also lets transients through.

**Fix**: limiter threshold −6 dB, attack 1 ms, then a plain `GainNode` trim of 0.7 before the destination.
Check by recording a flight and running `ffmpeg -af ebur128=peak=true`.
