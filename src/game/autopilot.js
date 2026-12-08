// Autopilot (P): steers toward the minimap "best line"; height is handled by the
// ship's assist mode. Keys still work on top: W/S height, Shift boost, Z/X rolls.
import { clamp, params } from '../core/config.js';

export function autopilotInput(ship, path, kb) {
  if (path.length < 4) return { ...kb, turn: 0 };
  const [tx, tz] = path[3];
  const dx = tx - ship.pos.x, dz = tz - ship.pos.z;
  const cross = ship.fwd.x * dz - ship.fwd.z * dx; // > 0: target is to the right
  const dot = ship.fwd.x * dx + ship.fwd.z * dz;
  const ang = Math.atan2(cross, dot);
  return { ...kb, turn: clamp(ang * 2.2, -1, 1), boost: kb.boost || params.has('boost') };
}
