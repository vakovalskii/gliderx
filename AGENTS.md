# AGENTS.md

> **GliderX · Water Rift** — a three.js browser game: a mirror ground-effect glider over an FFT ocean,
> canyons and desert. Live at https://gliderx.neuraldeep.ru, code MIT.
> Before working read [docs/README.md](docs/README.md) — the knowledge base (OntoShip / gitmark).
> - After any change: `npm run build` passes and the page loads without console errors.
> - No hosts, server paths or secrets in the repo (deploy reads them from the environment).
> - Every bundled asset gets a row in `THIRD_PARTY_NOTICES.md`; only CC0 / CC BY / CC BY-SA / MIT.
> - Docs are md + git: add/move a doc → update its folder `README.md`, then `gitmark lint` and `index`.
> - Don't leave headless browsers running: measure, then close.
>
> ```
> docs/            knowledge base: README.md — master index
>   services/      ship, world, audio, render, ui — one folder per subsystem
>   reference/     architecture (module map), physics, assets & licenses
>   ops/           runbooks (run, deploy, video) and gotchas
>   decisions/     ADRs;  reports/ dated write-ups;  plans/ backlog
> src/             game code (boot.js → main.js composition root)
> public/          audio, music, credits/tracks pages
> tools/           deploy.sh, video/ (social cut pipeline)
> ```

## Run and check

`npm install`, `npm run dev` → http://127.0.0.1:5180, `npm run build` → `dist/`.
Profiler: `/?prof&fps=0`, then `window.__prof`; `window.__game` exposes the modules.
More: [docs/ops/run-and-profile.md](docs/ops/run-and-profile.md).

## Knowledge base

```bash
python3 <ontoship>/skills/kb-search/gitmark.py lint     # ontology invariants I1–I9
python3 <ontoship>/skills/kb-search/gitmark.py index    # search index (.gitmark/, not committed)
python3 <ontoship>/skills/kb-search/gitmark.py map -o docs-map.html
```
