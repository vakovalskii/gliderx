// Where the flight starts: the middle of an open sea, nose toward the nearest
// big cliffs (preferring the sunset side so the first view is backlit).
import { height } from '../world/world.js';

export function findSpawn(sunDir) {
  for (let i = 0; i < 6000; i++) {
    const r = i * 12, a = i * 0.618 * Math.PI * 2;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (height(x, z) > -18) continue;
    let open = true;
    for (let k = 0; k < 8 && open; k++) {
      const aa = (k / 8) * Math.PI * 2;
      if (height(x + Math.cos(aa) * 450, z + Math.sin(aa) * 450) > -6) open = false;
    }
    if (!open) continue;
    let bestA = 0, best = Infinity;
    for (let k = 0; k < 48; k++) {
      const aa = (k / 48) * Math.PI * 2;
      const dx = Math.cos(aa), dz = Math.sin(aa);
      for (let dd = 500; dd < 5000; dd += 100) {
        if (height(x + dx * dd, z + dz * dd) > 60) {
          const score = dd - 900 * Math.max(0, dx * sunDir.x + dz * sunDir.z);
          if (score < best) { best = score; bestA = aa; }
          break;
        }
      }
    }
    const dx = Math.cos(bestA), dz = Math.sin(bestA);
    return { x, z, yaw: Math.atan2(-dx, -dz) };
  }
  return { x: 0, z: 0, yaw: 0 };
}
