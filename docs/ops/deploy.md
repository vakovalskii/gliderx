---
node_type: runbook
title: Deploy
description: "Roll out (deploy) a new GliderX build as static files with an atomic release switch, keep old assets for open tabs, and roll back."
service: ops
status: active
updated: 2026-12-08
tags: [выкладка, деплой, откат, релиз, сервер]
links:
  documents: [/tools/deploy.sh]
generated: { by: claude-code/opus-5-5, at: 2026-12-08T03:00:00Z }
---

# Deploy

```bash
SRV=user@host SITE_ROOT=/opt/<site> tools/deploy.sh
```
Builds, uploads to `releases/<timestamp>`, copies the previous release's hashed `assets/` in (open tabs
keep working), switches the `current` symlink atomically. Rollback: point `current` at an older release.
The vhost (nginx) serves `current`, caches `/assets/` immutable, `index.html` no-cache, audio 1 day.
Host, paths and DNS live outside the repo. After a deploy: open the site over https, start a flight,
check the console.
