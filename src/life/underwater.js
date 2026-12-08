// Underwater life: swaying kelp forests on the sea floor and drifting glowing jellyfish.
// Instances are re-scattered around the ship as it travels.
import * as THREE from 'three';
import { height } from '../world/world.js';

const hash = (x, z, s) => { const v = Math.sin(x * 127.1 + z * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); };

export function createUnderwater(scene, time) {
  // ---- kelp ----
  const CELL = 14, GRID = 56; // 56x56 cells of 14 m around the ship
  const kelpGeo = new THREE.PlaneGeometry(1.1, 1, 1, 14);
  kelpGeo.translate(0, 0.5, 0);
  const kelpMat = new THREE.MeshStandardMaterial({ color: 0x4f6a2a, roughness: 0.8, side: THREE.DoubleSide, emissive: 0x0b1a08 });
  kelpMat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = time;
    sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      float hf = position.y;
      float id = float(gl_InstanceID);
      float sway = sin(uTime * 0.9 + id * 1.7 + hf * 2.5) * 0.9 + sin(uTime * 0.37 + id) * 0.6;
      transformed.x += sway * hf * hf * 0.9;
      transformed.z += cos(uTime * 0.7 + id * 2.3 + hf * 2.0) * hf * hf * 0.5;
      transformed.x *= 1.0 - hf * 0.5;`);
  };
  const kelp = new THREE.InstancedMesh(kelpGeo, kelpMat, GRID * GRID);
  kelp.frustumCulled = false;
  scene.add(kelp);

  // ---- jellyfish ----
  const JN = 90;
  const bell = new THREE.SphereGeometry(1, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.55);
  const jellyMat = new THREE.ShaderMaterial({
    uniforms: { uTime: time },
    vertexShader: `uniform float uTime; varying float vF; varying float vId;
      void main(){
        float id = float(gl_InstanceID);
        float pulse = 0.85 + 0.15 * sin(uTime * 2.2 + id * 1.3);
        vec3 p = position * vec3(pulse, 1.0 / pulse, pulse);
        vec4 mv = modelViewMatrix * instanceMatrix * vec4(p, 1.0);
        vec3 n = normalize(normalMatrix * mat3(instanceMatrix) * normal);
        vF = 1.0 - abs(dot(n, normalize(-mv.xyz)));
        vId = id;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform float uTime; varying float vF; varying float vId;
      void main(){
        vec3 a = vec3(1.0, 0.35, 0.85), b = vec3(0.3, 0.95, 1.0);
        vec3 c = mix(a, b, fract(vId * 0.37));
        float glow = (0.25 + 1.6 * pow(vF, 2.0)) * (0.7 + 0.3 * sin(uTime * 3.0 + vId));
        gl_FragColor = vec4(c * glow * 2.0, 1.0);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const jelly = new THREE.InstancedMesh(bell, jellyMat, JN);
  jelly.frustumCulled = false;
  scene.add(jelly);
  const J = Array.from({ length: JN }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), s: 1, ok: false }));

  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  let cx = 1e9, cz = 1e9;

  function scatterKelp(px, pz) {
    cx = Math.round(px / CELL) * CELL; cz = Math.round(pz / CELL) * CELL;
    let n = 0;
    for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) {
      const gx = cx + (i - GRID / 2) * CELL, gz = cz + (j - GRID / 2) * CELL;
      const x = gx + (hash(gx, gz, 1) - 0.5) * CELL, z = gz + (hash(gx, gz, 2) - 0.5) * CELL;
      const h = height(x, z);
      const depth = -h;
      const dense = hash(Math.floor(gx / 90), Math.floor(gz / 90), 3); // patchy forests
      if (depth > 9 && depth < 55 && dense > 0.3 && hash(gx, gz, 4) < 0.85) {
        const tall = Math.min(depth - 3, 8 + hash(gx, gz, 5) * 20);
        q.setFromAxisAngle(up, hash(gx, gz, 6) * 6.28);
        m.compose(sc.set(x, h, z), q, new THREE.Vector3(1 + hash(gx, gz, 7), tall, 1));
      } else {
        m.makeScale(0, 0, 0);
      }
      kelp.setMatrixAt(n++, m);
    }
    kelp.instanceMatrix.needsUpdate = true;
  }

  function placeJelly(j, ship) {
    for (let tries = 0; tries < 6; tries++) {
      const a = Math.random() * Math.PI * 2, d = 40 + Math.random() * 320;
      const x = ship.pos.x + Math.cos(a) * d, z = ship.pos.z + Math.sin(a) * d;
      const floor = height(x, z);
      if (floor < -10) {
        j.p.set(x, Math.max(floor + 4, -8 - Math.random() * 70), z);
        j.v.set((Math.random() - 0.5) * 0.6, 0.3 + Math.random() * 0.3, (Math.random() - 0.5) * 0.6);
        j.s = 0.8 + Math.random() * 2.2; j.ok = true;
        return;
      }
    }
    j.ok = false;
  }

  return {
    update(dt, ship, t) {
      if (Math.hypot(ship.pos.x - cx, ship.pos.z - cz) > CELL * 8) scatterKelp(ship.pos.x, ship.pos.z);
      for (let i = 0; i < JN; i++) {
        const j = J[i];
        if (!j.ok || j.p.distanceTo(ship.pos) > 420 || j.p.y > -2) placeJelly(j, ship);
        if (j.ok) {
          const pulse = Math.max(0, Math.sin(t * 2.2 + i * 1.3));
          j.p.addScaledVector(j.v, dt * (0.4 + pulse));
          j.v.y = Math.sin(t * 0.2 + i) * 0.25 + 0.15;
          const dd = j.p.distanceTo(ship.pos);
          if (dd < 25) j.p.addScaledVector(sc.copy(j.p).sub(ship.pos).normalize(), (25 - dd) * dt);
          m.compose(j.p, q.identity(), sc.setScalar(j.ok ? j.s : 0));
        } else m.makeScale(0, 0, 0);
        jelly.setMatrixAt(i, m);
      }
      jelly.instanceMatrix.needsUpdate = true;
    },
    meshes: [kelp, jelly],
  };
}
