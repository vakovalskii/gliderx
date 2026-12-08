// Chase camera.
// Free flight: orientation slerps toward the ship's quaternion, so the ship stays
// in one spot on screen through loops and rolls (no degenerate up-vector).
// Assist mode: classic world-up chase with a little roll. C = look back.
import * as THREE from 'three';
import { clamp, damp } from '../core/config.js';
import { ground, height } from '../world/world.js';

export function createChaseCamera(camera) {
  const pos = new THREE.Vector3();
  const look = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const tilt = new THREE.Quaternion();
  const tmp = new THREE.Vector3();
  const X = new THREE.Vector3(1, 0, 0);
  let init = false, initQ = false, orbit = 0;

  return {
    /** title screen: slow orbit around the parked ship */
    orbit(ship, dt) {
      orbit += dt * 0.12;
      pos.set(Math.sin(orbit) * 22, 4 + Math.sin(orbit * 0.7) * 2, Math.cos(orbit) * 22).add(ship.pos);
      camera.position.copy(pos);
      camera.up.set(0, 1, 0);
      camera.lookAt(ship.pos);
      camera.fov = 55;
      camera.updateProjectionMatrix();
    },

    follow(ship, dt, t, lookBack) {
      const f = ship.fwd, u = ship.up;
      const back = 17 + Math.min(10, ship.speed * 0.03);
      const shipLocked = !ship.hold && !lookBack;
      // ride along with the ship first, so smoothing only handles turns — not speed
      // (otherwise the lag grows with velocity and at Mach 1.5 the ship is a dot on the horizon)
      if (init && this._prev) pos.add(this._d.subVectors(ship.pos, this._prev));
      (this._prev ||= ship.pos.clone()).copy(ship.pos);
      this._d ||= ship.pos.clone();

      if (shipLocked) {
        if (!initQ) { q.copy(ship.q); initQ = true; }
        q.slerp(ship.q, 1 - Math.exp(-7 * dt));
        tmp.set(0, 5.2, back).applyQuaternion(q).add(ship.pos).addScaledVector(ship.right, -ship.vLat * 0.06);
        if (!init) { pos.copy(tmp); init = true; }
        pos.lerp(tmp, 1 - Math.exp(-16 * dt));
      } else {
        initQ = false;
        tmp.set(ship.pos.x - f.x * back + u.x * 5.2, ship.pos.y - f.y * back + u.y * 5.2, ship.pos.z - f.z * back + u.z * 5.2);
        tmp.addScaledVector(ship.right, -ship.vLat * 0.08);
        if (!init) { pos.copy(tmp); init = true; }
        pos.x = damp(pos.x, tmp.x, 7, dt); pos.y = damp(pos.y, tmp.y, 5, dt); pos.z = damp(pos.z, tmp.z, 7, dt);
        look.set(ship.pos.x + f.x * 28 + u.x * 1.5, ship.pos.y + f.y * 28 + u.y * 1.5, ship.pos.z + f.z * 28 + u.z * 1.5);
        if (lookBack) {
          pos.set(ship.pos.x + f.x * 16, ship.pos.y + 4.5, ship.pos.z + f.z * 16);
          look.set(ship.pos.x - f.x * 40, ship.pos.y - 2, ship.pos.z - f.z * 40);
        }
      }

      // camera inside rock? slide it along the boom toward the ship instead of popping up
      for (let i = 0; i < 8 && pos.y < height(pos.x, pos.z) + 1.8; i++) pos.lerp(ship.pos, 0.25);
      // floor under the camera: smoothed, so pitching up low over waves/ground doesn't make it
      // snap to every crest frame by frame (that was the shudder)
      const cgRaw = (ship.underwater ? height(pos.x, pos.z) : ground(pos.x, pos.z, t)) + 2.2;
      this._floor = this._floor == null ? cgRaw : Math.max(cgRaw - 1.2, damp(this._floor, cgRaw, cgRaw > this._floor ? 10 : 3, dt));
      if (pos.y < this._floor) pos.y = damp(pos.y, this._floor, 14, dt);

      camera.position.copy(pos);
      // shake = smooth low-frequency noise (sum of sines), not per-frame white jitter
      this._st = (this._st || 0) + dt;
      const near = Math.max(0, 1 - ship.agl / 8) * Math.min(1, ship.speed / 300) * 0.06;  // faint ground-effect buzz
      const sh = Math.min(0.9, ship.shake * 0.6 + near);
      if (sh > 0.002) {
        const T = this._st;
        tmp.set(Math.sin(T * 23.1) + 0.5 * Math.sin(T * 41.7 + 1.3), Math.sin(T * 27.3 + 2.1) + 0.5 * Math.sin(T * 37.9), Math.sin(T * 19.7 + 0.7) * 0.5);
        camera.position.addScaledVector(tmp, sh * 0.5);
      }

      if (shipLocked) {
        tilt.setFromAxisAngle(X, -Math.atan2(3.7, 28 + back));
        camera.quaternion.copy(q).multiply(tilt);
      } else {
        camera.up.set(0, 1, 0);
        camera.lookAt(look);
        if (ship.hold) camera.rotateZ(ship.roll * 0.22);
      }
      camera.fov = damp(camera.fov, clamp(66 + (ship.speed - 50) * 0.06 + ship.flow * 5, 62, 88) + 14 * (ship.mega || 0), 3, dt);
      camera.updateProjectionMatrix();
    },
  };
}
