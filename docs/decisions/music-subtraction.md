---
node_type: decision
title: Subtract the game music for edits
description: "Decision to remove the known game track from gameplay recordings by aligned least-squares subtraction, so a montage gets one continuous music bed instead of jumps at every cut."
service: media
status: active
updated: 2026-12-08
tags: [музыка, вычитание, видео, звук]
links:
  implemented_by: [/tools/video/sep_music.py]
  relates_to: [../ops/social-video.md]
generated: { by: claude-code/opus-5-5, at: 2026-12-08T03:00:00Z }
---

# Subtract the game music for edits

**Context**: recordings carry the game's music mixed into the SFX. Cutting clips makes the music jump at
every cut; muting loses the engine and water that sell the game.

**Decision**: the track is a known file from `public/music`, so find it in the recording
(cross-correlation, linear drift ~5 µs/s), fit a per-block gain (the music bus gain varies with flow) and
subtract. Music correlation in the stem drops from 0.88 to 0.06; then lay one clean copy of the track under
the whole edit.

**Alternatives**: AI source separation (heavier, artifacts), random clip audio with crossfades (music
jumps), muting (no game sound).
