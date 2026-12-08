// Spawns lone giant waves ahead of the ship over open sea and moves them toward it.
import { ROGUES, height } from './world.js';

export function createRogues() {
  const st = ROGUES.map(() => ({ life: 0, speed: 0 }));
  let cooldown = 6;
  return {
    update(dt, ship) {
      cooldown -= dt;
      for (let i = 0; i < ROGUES.length; i++) {
        const r = ROGUES[i], s = st[i];
        if (s.life > 0) {
          s.life -= dt;
          r[0] += r[2] * s.speed * dt; r[1] += r[3] * s.speed * dt;
          // grow in, die out; collapse over shallow water
          const depth = -height(r[0], r[1]);
          const k = Math.min(1, s.life / 6, (s.maxLife - s.life) / 4) * Math.min(1, Math.max(0, (depth - 4) / 14));
          r[4] = s.H * Math.max(0, k);
          if (s.life <= 0) r[4] = 0;
        } else if (cooldown <= 0 && ship.overWater) {
          // place it 700-1100 m ahead, travelling back toward the ship (±35°)
          const d = 700 + Math.random() * 400, lat = (Math.random() - 0.5) * 500;
          const cx = ship.pos.x + ship.fwd.x * d + ship.right.x * lat, cz = ship.pos.z + ship.fwd.z * d + ship.right.z * lat;
          if (height(cx, cz) > -15) { cooldown = 1; continue; }
          const fl = Math.hypot(ship.fwd.x, ship.fwd.z) || 1;
          const a = Math.atan2(-ship.fwd.z / fl, -ship.fwd.x / fl) + (Math.random() - 0.5) * 1.2;
          r[0] = cx; r[1] = cz; r[2] = Math.cos(a); r[3] = Math.sin(a);
          r[5] = 280 + Math.random() * 420;
          s.H = 12 + Math.random() * 6; s.speed = 16 + Math.random() * 8;
          s.life = s.maxLife = 45; r[4] = 0;
          cooldown = 9 + Math.random() * 8;
        }
      }
    },
  };
}
