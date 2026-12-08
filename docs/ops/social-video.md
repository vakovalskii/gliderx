---
node_type: runbook
title: Make the social video
description: "How to turn macOS screen recordings of GliderX into a beat-cut social video (16:9 and 9:16) with the game music removed and one clean music bed."
service: media
status: active
updated: 2026-12-08
tags: [видео, ролик, монтаж, соцсети, склейка, музыка]
links:
  documents: [/tools/video/sep_music.py, /tools/video/build_cut.py, /tools/video/beats.json]
  relates_to: [../decisions/music-subtraction.md, ../reports/2026-12-08-social-cut.md]
generated: { by: claude-code/opus-5-5, at: 2026-12-08T03:00:00Z }
---

# Make the social video

1. **Record** gameplay (macOS screen recording with system audio). Recordings stay out of git; put them in
   a project dir as `src/rec-<id>.mov`.
2. **Markup**: contact sheets every 4 s, then 1 fps around candidate moments
   (`ffmpeg -vf "fps=1,scale=400:-1,drawtext=…,tile=8xN"`); loudness timeline with `ebur128`.
3. **Remove the game music** (needs numpy):
   `python3 tools/video/sep_music.py src/rec-<id>.mov public/music/<track>.mp3 stems/sfx-<id>.wav` —
   finds the track in the recording and subtracts it ([why](../decisions/music-subtraction.md)).
4. **Beat map** of the bed: nd-video-studio `scripts/beat_map.py audio/music.mp3 beats.json` (librosa).
5. **Edit list** at the top of `tools/video/build_cut.py`: (recording, start, bars, caption). Cuts land on
   downbeats; pick `M0` so the track's drop lands on the strongest clip.
6. **Render**: `WORK=<project dir> python3 tools/video/build_cut.py h v` → `renders/gliderx-16x9.mp4`,
   `renders/gliderx-9x16.mp4`. Mix: SFX −17 LUFS, music −21 LUFS ducked under SFX, master −13 LUFS
   integrated (measures ~−14), true peak ≤ −1 dBTP.
7. **Check**: `ffmpeg -af ebur128=peak=true` on the output; a contact sheet of the render.
