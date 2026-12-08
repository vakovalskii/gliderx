// Gameplay-driven particles: water spray, crest foam, rock dust, lift-jet wash,
// scrape sparks, boost sparks and wing-tip vapour.
import * as THREE from 'three';
import { clamp } from '../core/config.js';
import { height, waterHeight, ground, info } from '../world/world.js';
import { Particles } from './particles.js';
import { Trail } from './trails.js';

export function createEffects(scene, sunCol, sunDir) {
  const soft = new Particles(scene, 6000, false); // spray, mist, dust
  const glow = new Particles(scene, 1500, true); // sparks, droplet glints
  const trailL = new Trail(scene, 34), trailR = new Trail(scene, 34);
  const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();
  let sprayAcc = 0, dustAcc = 0, liftAcc = 0;

  function emit(ship, inp, t, audio) {
    const p = ship.pos, f = ship.fwd, r = ship.right;
    const sp = ship.speed;
    const W = 1.6 + 0.25 * sunCol.r;

    // bubbles trailing the hull underwater
    if (ship.underwater) {
      for (let i = 0; i < 6; i++) {
        const back = 3 + Math.random() * 4, lat = (Math.random() - 0.5) * 3;
        const x = p.x - f.x * back + r.x * lat, y = p.y - f.y * back + (Math.random() - 0.5) * 1.5, z = p.z - f.z * back + r.z * lat;
        soft.emit(x, y, z, (Math.random() - 0.5) * 2, 1 + Math.random() * 2, (Math.random() - 0.5) * 2,
          0.9, 1.1, 1.15, 0.12 + Math.random() * 0.25, 0.4, 0.75, 1.5 + Math.random() * 2, -4, 1.2);
      }
    }
    // water spray: side sheets, a tall rooster tail and fine mist
    if (ship.overWater && !ship.underwater && ship.aglWater < 26) {
      const lw = Math.min(1.5, 1 - ship.aglWater / 26);
      sprayAcc += lw * lw * clamp(sp / 55, 0.4, 2.6) * 600 * dt_;
      while (sprayAcc > 1) {
        sprayAcc--;
        const kind = Math.random();
        if (kind < 0.3) {
          const side = Math.random() < 0.5 ? -1 : 1;
          const lat = (1 + Math.random() * 6) * side, back = Math.random() * 6;
          const x = p.x + r.x * lat - f.x * back, z = p.z + r.z * lat - f.z * back;
          const y = waterHeight(x, z, t) + 0.2;
          const out = (4 + Math.random() * 12) * side * (0.6 + lw);
          soft.emit(x, y, z, -f.x * sp * 0.25 + r.x * out * 1.4, (8 + Math.random() * 20) * (0.4 + lw), -f.z * sp * 0.25 + r.z * out,
            W, W * 0.98, W * 0.94, 0.1 + Math.random() * 0.3, 2.5, 0.9, 0.7 + Math.random() * 0.8, 9.8, 0.6);
          if (Math.random() < 0.35) glow.emit(x, y, z, -f.x * sp * 0.3 + r.x * out * 1.2, (6 + Math.random() * 14) * (0.4 + lw), -f.z * sp * 0.3 + r.z * out * 1.2,
            1.2, 1.2, 1.15, 0.07 + Math.random() * 0.08, 0, 1, 0.5 + Math.random() * 0.6, 9.8, 0.3);
        } else if (kind < 0.8) {
          // rooster tail: a tall plume shooting straight up behind the hull, higher the faster and lower you go
          const back = 4 + Math.random() * 8;
          const x = p.x - f.x * back + (Math.random() - 0.5) * 2, z = p.z - f.z * back + (Math.random() - 0.5) * 2;
          const y = waterHeight(x, z, t) + 0.3;
          const up = (25 + Math.random() * 55) * lw * clamp(sp / 140, 0.5, 1.8);
          soft.emit(x, y, z, -f.x * sp * 0.3 + (Math.random() - 0.5) * 7, up, -f.z * sp * 0.3 + (Math.random() - 0.5) * 7,
            W, W, W * 0.97, 0.16 + Math.random() * 0.5, 3.5, 0.9, 1.6 + Math.random() * 1.4, 9.8, 0.25);
        } else {
          const x = p.x + (Math.random() - 0.5) * 10 - f.x * Math.random() * 12, z = p.z + (Math.random() - 0.5) * 10 - f.z * Math.random() * 12;
          const y = waterHeight(x, z, t) + 1 + Math.random() * 3;
          soft.emit(x, y, z, -f.x * sp * 0.08, 1 + Math.random() * 2, -f.z * sp * 0.08,
            W * 0.9, W * 0.9, W * 0.92, 1.5 + Math.random() * 2, 2.5, 0.16, 1.4 + Math.random() * 1.0, -0.2, 0.8);
        }
      }
    }

    // slicing through a crest: two sheets of water peel off the hull like a knife through it
    if ((ship.submerge || 0) > 0.05) {
      const k = Math.min(1, ship.submerge * 1.5);
      for (let i = 0; i < 32 * k; i++) {
        const side = Math.random() < 0.5 ? -1 : 1;
        const back = Math.random() * 10 - 3, lat = side * (1 + Math.random() * 3);
        const x = p.x + r.x * lat - f.x * back, z = p.z + r.z * lat - f.z * back;
        const y = waterHeight(x, z, t) + Math.random() * 0.5;
        const out = side * (14 + Math.random() * 26) * (0.5 + k) * Math.min(1.6, sp / 150);
        soft.emit(x, y, z, r.x * out - f.x * sp * 0.1, 10 + Math.random() * 28 * k, r.z * out - f.z * sp * 0.1,
          W, W, W * 0.97, 0.15 + Math.random() * 0.5, 3, 0.95, 0.9 + Math.random() * 0.9, 9.8, 0.4);
      }
    }
    // smashing through a crest: a wall of white water
    if (ship.waveHit > 0.15) {
      const n = Math.floor(200 * ship.waveHit);
      for (let i = 0; i < n; i++) {
        const lat = (Math.random() - 0.5) * 22, fw = Math.random() * 10 - 2;
        const x = p.x + r.x * lat + f.x * fw, z = p.z + r.z * lat + f.z * fw;
        const y = waterHeight(x, z, t) + 0.3;
        const up = 14 + Math.random() * 45 * ship.waveHit;
        soft.emit(x, y, z, f.x * sp * 0.15 + r.x * lat * 1.4, up, f.z * sp * 0.15 + r.z * lat * 1.4,
          W, W, W * 0.97, 0.2 + Math.random() * 0.6, 3, 0.9, 1.2 + Math.random() * 1.2, 9.8, 0.5);
      }
      if (audio.splash) audio.splash(ship.waveHit);
    }

    // drifting over water: the outer side throws a sheet of spray
    if (ship.overWater && !ship.underwater && ship.aglWater < 16 && Math.abs(ship.slip) > 0.08) {
      const k = Math.min(1, (Math.abs(ship.slip) - 0.08) * 4) * (1 - ship.aglWater / 16);
      const side = ship.slip > 0 ? 1 : -1;
      for (let i = 0; i < 40 * k; i++) {
        const lat = side * (2 + Math.random() * 7), back = Math.random() * 6;
        const x = p.x + r.x * lat - f.x * back, z = p.z + r.z * lat - f.z * back;
        const y = waterHeight(x, z, t) + 0.2;
        const out = side * (8 + Math.random() * 16) * k;
        soft.emit(x, y, z, r.x * out - f.x * sp * 0.1, 4 + Math.random() * 10 * k, r.z * out - f.z * sp * 0.1,
          W, W, W * 0.96, 0.3 + Math.random() * 0.9, 3.5, 0.85, 0.8 + Math.random() * 0.8, 9.8, 0.5);
      }
    }
    // wind tearing foam off nearby wave crests
    if (ship.overWater) {
      for (let i = 0; i < 6; i++) {
        const a = Math.random() * Math.PI * 2, d = 20 + Math.random() * 140;
        const x = p.x + f.x * d * 0.6 + Math.cos(a) * d, z = p.z + f.z * d * 0.6 + Math.sin(a) * d;
        const wh = waterHeight(x, z, t);
        if (wh > 5) soft.emit(x, wh + 0.3, z, 3 + Math.random() * 3, 1.5 + Math.random() * 3, 1 + Math.random() * 2,
          1.5, 1.5, 1.45, 0.5 + Math.random() * 1.2, 3, 0.55, 1.0 + Math.random(), 4, 0.6);
      }
    }

    // dust over rock: lower = more
    if (!ship.overWater && ship.agl < 32) {
      const low = 1 - ship.agl / 32;
      dustAcc += low * low * clamp(sp / 55, 0.3, 2.4) * 320 * dt_;
      while (dustAcc > 1) {
        dustAcc--;
        const lat = (Math.random() - 0.5) * (6 + 10 * low), back = Math.random() * 8;
        const x = p.x + r.x * lat - f.x * back, z = p.z + r.z * lat - f.z * back;
        const out = lat * (1.5 + 3 * low);
        const gy = height(x, z);
        const salty = info.salt > 0.4;
        soft.emit(x, gy + 0.5, z, -f.x * sp * 0.15 + r.x * out, 2 + Math.random() * (4 + 10 * low), -f.z * sp * 0.15 + r.z * out,
          salty ? 1.25 : 0.62, salty ? 1.2 : 0.44, salty ? 1.12 : 0.28, 2.5 + Math.random() * 4, 3.5, 0.22 + 0.2 * low, 2.5 + Math.random() * 2, -0.25, 0.9);
      }
    }

    // air-cushion bow wave over land: dust blown out ahead and to the sides at speed
    if (!ship.overWater && ship.agl < 20 && sp > 120) {
      const k = (1 - ship.agl / 20) * Math.min(1, (sp - 120) / 200);
      for (let i = 0; i < 26 * k; i++) {
        const side = Math.random() < 0.5 ? -1 : 1;
        const ahead = 10 + Math.random() * 18, lat = side * (2 + Math.random() * 14);
        const x = p.x + f.x * ahead + r.x * lat, z = p.z + f.z * ahead + r.z * lat;
        const gy = height(x, z);
        if (gy < 0) continue;
        const out = side * (10 + Math.random() * 20) * k;
        soft.emit(x, gy + 0.4, z, r.x * out + f.x * sp * 0.05, 3 + Math.random() * 9 * k, r.z * out + f.z * sp * 0.05,
          0.66, 0.5, 0.34, 1.5 + Math.random() * 2.5, 3, 0.3 * k, 1.2 + Math.random(), -0.2, 1.2);
      }
    }
    // lift jets blow the surface away
    if (inp.lift && ship.agl < 50) {
      liftAcc += (1 - ship.agl / 50) * 160 * dt_;
      while (liftAcc > 1) {
        liftAcc--;
        const a = Math.random() * Math.PI * 2;
        const x = p.x + Math.cos(a) * 2, z = p.z + Math.sin(a) * 2;
        const gy = ground(x, z, t);
        const v = 12 + Math.random() * 10;
        if (ship.overWater) soft.emit(x, gy + 0.3, z, Math.cos(a) * v, 2 + Math.random() * 4, Math.sin(a) * v, W, W, W * 0.96, 0.8 + Math.random() * 1.5, 2, 0.6, 1.0, 6, 1.5);
        else soft.emit(x, gy + 0.5, z, Math.cos(a) * v, 1 + Math.random() * 2, Math.sin(a) * v, 0.55, 0.38, 0.24, 2.5, 3, 0.3, 2.2, -0.2, 1.4);
      }
    }

    // scrape sparks
    if (ship.impact > 0) {
      audio.impact(ship.impact);
      for (let i = 0; i < 90 * ship.impact; i++) {
        const v = 10 + Math.random() * 25;
        glow.emit(p.x, p.y - 1, p.z, (Math.random() - 0.5) * v + f.x * sp * 0.3, Math.random() * v * 0.7, (Math.random() - 0.5) * v + f.z * sp * 0.3,
          3, 1.4, 0.4, 0.25 + Math.random() * 0.3, -0.5, 1, 0.5 + Math.random() * 0.6, 14, 0.5);
      }
      for (let i = 0; i < 25; i++) {
        soft.emit(p.x + (Math.random() - 0.5) * 4, p.y - 1.5, p.z + (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 8, Math.random() * 5, (Math.random() - 0.5) * 8,
          0.5, 0.35, 0.22, 3 + Math.random() * 4, 2.5, 0.45, 2.5, -0.2, 1.0);
      }
    }

    // boost sparks from the nozzles
    if (inp.boost) {
      for (const sx of [-1.2, 1.2]) {
        tmp.set(sx, 0, 5.0).applyQuaternion(ship.group.quaternion).add(p);
        if (Math.random() < 0.6) glow.emit(tmp.x, tmp.y, tmp.z, -f.x * 30 + (Math.random() - 0.5) * 3, -f.y * 30 + (Math.random() - 0.5) * 3, -f.z * 30 + (Math.random() - 0.5) * 3,
          2.4, 1.0, 0.4, 0.2, -0.6, 0.8, 0.25, 0, 3);
      }
    }

    // wing-tip vapour under g-load, at speed and during rolls
    const g = Math.abs(ship.yawVel) * sp / 30 + Math.max(0, ship.pitch) * 1.5 + (sp > 85 ? (sp - 85) / 40 : 0) + Math.abs(ship.slip) * 4;
    const str = Math.max(clamp(g - 0.35, 0, 1), ship.barrelT < 1 ? 1 : 0) * (ship.agl < 300 ? 1 : 0.5);
    tmp2.set(1, 0, 0).applyQuaternion(ship.group.quaternion);
    trailL.push(tmp.copy(ship.wingTips[0]).applyMatrix4(ship.model.matrixWorld), tmp2, str);
    trailR.push(tmp.copy(ship.wingTips[1]).applyMatrix4(ship.model.matrixWorld), tmp2, str);
  }

  let dt_ = 0;
  const camPrev = new THREE.Vector3(), camVel = new THREE.Vector3();
  let camInit = false;
  return {
    emit(ship, inp, t, dt, audio) { dt_ = dt; emit(ship, inp, t, audio); },
    update(dt, camera, dpr) {
      const scale = (innerHeight * dpr) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
      // camera velocity: particles streak by their speed *relative* to the viewer
      if (camInit && dt > 0) camVel.subVectors(camera.position, camPrev).divideScalar(dt);
      camPrev.copy(camera.position); camInit = true;
      for (const ps of [soft, glow]) {
        ps.uniforms.uCamVel.value.copy(camVel);
        ps.uniforms.uRes.value.set(innerWidth * dpr, innerHeight * dpr);
        ps.uniforms.uScale.value = scale;
        ps.uniforms.uSunDir.value.copy(sunDir);
        ps.update(dt);
      }
    },
  };
}
