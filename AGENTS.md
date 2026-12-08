# AGENTS.md — GliderX · Water Rift

Notes for coding agents and contributors. Player-facing info is in `README.md`.

## Run / check

- `npm install`, `npm run dev` → http://127.0.0.1:5180 (HMR). `npm run build` → `dist/`.
- After every change: `npm run build` must pass, then load the page and check the console.
- Profiling: open `/?prof&fps=0`, `window.__prof` holds smoothed ms per frame stage. `window.__game` exposes
  ship, terrain, camera, renderer, post, water, audio. Don't leave headless browsers running — measure, then close.
- Deploy: `SRV=user@host SITE_ROOT=/opt/<site> tools/deploy.sh` (static, atomic `current` symlink, old assets kept).
  Never hardcode hosts/paths in the repo.

## Boot

`index.html` → `src/boot.js` (hardware gate: blocks phones/tablets, no WebGL2, software GPU; weak hardware →
`window.__RAZLOM_Q = 'low'`) → dynamic `import('./main.js')`. `main.js` is the composition root and frame loop.

## Module map

| File | Owns |
| --- | --- |
| `src/main.js` | creates everything, frame loop (60 fps cap), substepped ship update, reflection probe (every 4th frame), HUD/audio wiring |
| `src/core/config.js` | URL flags (`q`, `dpr`, `fps`, `prof`), `QUALITY`, `MAX_DPR` (auto 1.5), `FPS_CAP`, `clamp`/`damp` |
| `src/core/renderer.js` | renderer, post chain (sanitize → bloom at 1/3 res → output → grade with radial speed blur), dynamic DPR |
| `src/core/glsl.js`, `shared.js` | shared GLSL (fog) and shared uniforms (`time`, …) |
| `src/world/world.js` | the world function: height, canyon network, gorges, colours, analytic swell (`WAVES`), water height |
| `src/world/noise.js` | seeded simplex noise — fixed seeds, so every player gets the same world |
| `src/world/terrain.js`, `terrainWorker.js` | streamed LOD terrain chunks built in workers, rock/sand shader |
| `src/world/water.js` | sea surface: FFT + swell displacement, bow wave/trough, Mach footprint, wake, foam |
| `src/world/ocean/*` | vendored Ultra-Water FFT ocean (MIT, see `LICENSE-UltraWater`), patched with `uMinK` |
| `src/world/depthmap.js` | RG half-float map around the ship: R terrain height, G wave scale (CPU + GPU share it) |
| `src/world/sky.js`, `clouds.js`, `supernova.js`, `rogue.js` | sky/sun, cloud layer, sky event, rogue giant waves |
| `src/ship/ship.js` | model (mirror hull with heat glow, folding wings, shock/vapour cones) and all flight physics |
| `src/fx/effects.js`, `particles.js`, `trails.js` | spray / rooster tail / dust particles, GPU streak particles, wingtip trails |
| `src/game/camera.js`, `input.js`, `autopilot.js`, `spawn.js` | chase camera, keyboard+mouse, autopilot, start position |
| `src/life/birds.js`, `underwater.js` | bird flocks, kelp and jellyfish |
| `src/ui/hud.js`, `minimap.js` | title screen + HUD (speed/Mach, altitude, flow, hull heat), minimap |
| `src/audio/audio.js` | AudioContext, music playlist (`razlom.music.enabled` from `/tracks.html`), beds, one-shots |
| `src/audio/glider.js` | engine from recorded loops: core, whine (pitch glides with airspeed), body, low, idle, afterburner roar |
| `src/audio/watersfx.js` | water (cushion, rooster, churn, drops, slaps, cuts) and sand (grit, hiss, storm, bursts) from recordings |
| `src/audio/mix.js` | per-layer volumes (`razlom.mix.v3`) |

## Physics cheat-sheet (`ship.js`)

- Speed: cruise 70–110 m/s, boost up to 560 m/s (2000 km/h); ground effect adds speed low over the surface.
- **Mega-boost:** hold boost above 540 m/s for 0.8 s → 4.5 s burst to 1950–4150 m/s, 14 s cooldown, needs heat < 0.7.
  `main.js` substeps `ship.update` (~25 m per step) above 600 m/s so nothing tunnels through rock.
- **Hull heat** 0..1 (20–1200 °C): heats above ~480 m/s, cools in air, faster low over water, fastest when cutting
  a crest. At 1 → overheat: boost locked until heat < 0.45.
- **Ekranoplan cushion:** target 3 m over land, 10 m over sea, −1.6 m while cutting (W over water). Soft water floor
  at water height + 9 m; water never brakes the ship except real immersion. Only wall slams bounce.
- **Wings** fold with speed (`updateWings`): up to ~31° extra sweep and ~20° anhedral; agility ×1.45 spread → ×1.05 folded.
- Mach = speed / 343; shock cone half-angle asin(1/M); vapour cone at M 0.85–1.05; `boom` event at M 1.

## Assets & licenses

Every bundled audio file is listed with author and license in `THIRD_PARTY_NOTICES.md` (also served as
`/credits.html`). Adding an asset = adding a row there. Only CC0 / CC BY / CC BY-SA / MIT — no NC or
"personal use only" assets.
