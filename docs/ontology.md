---
node_type: reference
title: GliderX KB ontology — vocabularies
description: "Controlled vocabularies of the GliderX knowledge base: document types, subsystems (service), statuses and link types checked by gitmark lint."
service: _platform
status: active
updated: 2026-12-08
vocab:
  service: [ship, world, audio, render, ui, ops, media, _platform]
links:
  relates_to: [README.md]
generated: { by: claude-code/opus-5-5, at: 2026-12-08T03:00:00Z }
---

# GliderX KB ontology

The KB follows [OntoShip](https://github.com/vakovalskii/ontoship): every doc is an object with a
`node_type`, frontmatter properties and typed `links`. Rules for editing live in the OntoShip
`kb-curate` skill; this file only declares our vocabularies.

| field | values |
|---|---|
| `node_type` | service · reference · runbook · gotcha · decision · plan · guide · report · index |
| `service` | ship · world · audio · render · ui · ops · media · `_platform` (cross-cutting) |
| `status` | active · draft · deprecated · archived · frozen |
| link types | documents · depends_on · supersedes · relates_to · implemented_by · part_of |
