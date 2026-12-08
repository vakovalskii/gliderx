# GliderX · Water Rift

A browser game in three.js: a mirror-hulled ground-effect glider skimming an FFT ocean,
wide canyon rifts and desert at up to 2000 km/h — and, for a few seconds, up to 15 000 km/h.

**Play:** <https://gliderx.neuraldeep.ru> (desktop only: keyboard + mouse, WebGL 2)

Игра в браузере: зеркальный глайдер-экраноплан над океаном, каньонами и пустыней.
Чем ниже летишь — тем быстрее. Над водой можно резать гребни волн, на 2000 км/ч держи
форсаж — включится мегафорсаж, но корпус греется: остужай его брызгами у воды.

## Controls

| Key | Action |
| --- | --- |
| W / S | nose down / nose up (W over water — knife into a wave crest) |
| A / D | turn |
| Q / E | strafe |
| Z / X | barrel roll |
| Space / LMB | boost; hold it at 2000 km/h for the mega-boost |
| Shift / RMB | lift jets |
| Mouse | steer (click to capture) |
| C | look back |
| T / P / G | easy mode / autopilot / assist |
| M / N / H / I | music / next track / hide HUD / invert pitch |

## Features

- **Ocean:** Tessendorf FFT, 4 cascades, Jacobian foam, plus an analytic long swell shared by CPU physics and GPU.
- **Ekranoplan physics:** an air cushion holds the hull ~3 m over land and ~10 m over water; ground effect adds speed;
  cutting a crest throws a rooster tail; Mach cone, vapour cone at M≈1 and a sonic boom.
- **Variable-geometry wings** fold back and down into a dart as speed builds; agile with wings spread.
- **Mega-boost & hull heating:** 7–15 thousand km/h for 4.5 s; skin temperature up to 1200 °C, water spray cools it.
- **Audio:** Web Audio engine from recorded loops whose pitch rides airspeed, real water/sand recordings layered by
  what the hull is doing, procedural music playlist.
- **Light on hardware:** 60 fps cap, dynamic resolution, start-screen hardware check (phones blocked, weak GPUs → low quality).

## Run

```bash
npm install
npm run dev            # http://127.0.0.1:5180
npm run build          # -> dist/
```

URL flags: `?q=low|high` quality, `?dpr=1.0` resolution, `?fps=120` (or `0` uncapped), `?prof` frame profiler.
Music picker: `/tracks.html`. Credits: `/credits.html`.

Deploy (static): `SRV=user@host SITE_ROOT=/opt/<site> tools/deploy.sh` — atomic release switch, see the script.

## License

Code: [MIT](LICENSE). Music, sound effects and the vendored ocean simulation keep their own licenses
(CC0 / CC BY / CC BY-SA / MIT) — full list with authors in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
