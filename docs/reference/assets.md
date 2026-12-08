---
node_type: reference
title: Assets and licenses
description: "Where GliderX audio and music files live, which licenses are allowed for bundled assets and how credits reach the player."
service: _platform
status: active
updated: 2026-12-08
tags: [лицензии, авторы, звуки, музыка]
links:
  documents: [/THIRD_PARTY_NOTICES.md, /public/audio, /public/music, /public/credits.html]
generated: { by: claude-code/opus-5-5, at: 2026-12-08T03:00:00Z }
---

# Assets and licenses

- `public/audio/` — base SFX; `engine/`, `water/`, `sand/` — the loops and one-shots the engine and
  `watersfx.js` load; `public/music/` — 9 CC0 tracks.
- Allowed: CC0, CC BY, CC BY-SA (the modified file stays BY-SA), MIT. Never NC or "personal use only".
- Every file has a row in `THIRD_PARTY_NOTICES.md`; `public/credits.md` is a symlink to it and
  `/credits.html` renders it — that satisfies the in-game attribution of the CC BY assets.
- Candidates were auditioned on pick pages and the unused ones deleted; add new ones the same way.
