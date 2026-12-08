// Bird flocks: instanced, flapping birds moving in flocks (also drawn on the minimap).
import * as THREE from 'three';
import { ground } from '../world/world.js';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

function birdGeometry() {
  // body + two wings; aWing = how much the vertex flaps
  const v = [
    // body (diamond)
    0, 0, -0.55, -0.11, 0, 0.0, 0, 0.09, 0.05,
    0, 0, -0.55, 0, 0.09, 0.05, 0.11, 0, 0.0,
    -0.11, 0, 0.0, 0, 0, 0.65, 0, 0.09, 0.05,
    0, 0.09, 0.05, 0, 0, 0.65, 0.11, 0, 0.0,
    // tail
    -0.16, 0, 0.75, 0.16, 0, 0.75, 0, 0, 0.45,
    // left wing (inner + outer)
    -0.08, 0, -0.18, -0.6, 0.04, -0.1, -0.08, 0, 0.22,
    -0.6, 0.04, -0.1, -1.15, -0.02, 0.18, -0.08, 0, 0.22,
    // right wing
    0.08, 0, -0.18, 0.08, 0, 0.22, 0.6, 0.04, -0.1,
    0.6, 0.04, -0.1, 0.08, 0, 0.22, 1.15, -0.02, 0.18,
  ];
  const pos = new Float32Array(v);
  const wing = new Float32Array(pos.length / 3);
  for (let i = 0; i < wing.length; i++) wing[i] = Math.abs(pos[i * 3]) > 0.15 ? Math.abs(pos[i * 3]) : 0;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aWing', new THREE.BufferAttribute(wing, 1));
  geo.computeVertexNormals();
  geo.scale(1.5, 1.5, 1.5);
  return geo;
}

export class Birds {
  constructor(scene, time, flocks = 4, per = 40) {
    this.flocks = [];
    this.count = flocks * per;
    const geo = birdGeometry();
    this.flapAttr = new THREE.InstancedBufferAttribute(new Float32Array(this.count), 1);
    this.flapAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aFlap', this.flapAttr);
    const mat = new THREE.MeshStandardMaterial({ color: 0xe9e4da, roughness: 0.75, side: THREE.DoubleSide });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = time;
      sh.vertexShader = 'attribute float aWing;\nattribute float aFlap;\nuniform float uTime;\n' + sh.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         float ph = uTime * 10.0 + float(gl_InstanceID) * 1.37;
         transformed.y += sin(ph) * aWing * 0.75 * aFlap - (1.0 - aFlap) * aWing * 0.12;`
      );
    };
    this.mesh = new THREE.InstancedMesh(geo, mat, this.count);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    for (let f = 0; f < flocks; f++) {
      const birds = [];
      for (let i = 0; i < per; i++) birds.push({ p: new THREE.Vector3(), v: new THREE.Vector3(), flap: 1 });
      this.flocks.push({ birds, target: new THREE.Vector3(), timer: 0, placed: false });
    }
    this.m = new THREE.Matrix4();
    this.tmp = new THREE.Vector3();
    this.up = new THREE.Vector3(0, 1, 0);
    this.c = new THREE.Vector3(); this.av = new THREE.Vector3(); this.st = new THREE.Vector3();
  }

  pickTarget(fl, ship, time, near) {
    const d = near ? 150 + Math.random() * 450 : 250 + Math.random() * 700;
    const s = (Math.random() - 0.5) * 900;
    const x = ship.pos.x + ship.fwd.x * d + ship.right.x * s;
    const z = ship.pos.z + ship.fwd.z * d + ship.right.z * s;
    fl.target.set(x, ground(x, z, time) + 25 + Math.random() * 70, z);
    fl.timer = 8 + Math.random() * 10;
  }

  update(dt, ship, time) {
    let n = 0;
    for (const fl of this.flocks) {
      const B = fl.birds;
      if (!fl.placed || this.c.copy(B[0].p).distanceTo(ship.pos) > 1600) {
        this.pickTarget(fl, ship, time, !fl.placed);
        for (const b of B) {
          b.p.set(fl.target.x + (Math.random() - 0.5) * 40, fl.target.y + (Math.random() - 0.5) * 12, fl.target.z + (Math.random() - 0.5) * 40);
          b.v.set(Math.random() - 0.5, 0, Math.random() - 0.5).normalize().multiplyScalar(16);
        }
        fl.placed = true;
      }
      fl.timer -= dt;
      this.c.set(0, 0, 0); this.av.set(0, 0, 0);
      for (const b of B) { this.c.add(b.p); this.av.add(b.v); }
      this.c.multiplyScalar(1 / B.length); this.av.multiplyScalar(1 / B.length);
      if (fl.timer <= 0 || this.c.distanceTo(fl.target) < 40) this.pickTarget(fl, ship, time, false);

      for (let i = 0; i < B.length; i++) {
        const b = B[i];
        const st = this.st.set(0, 0, 0);
        st.addScaledVector(this.tmp.copy(this.c).sub(b.p), 0.06);
        st.addScaledVector(this.tmp.copy(this.av).sub(b.v), 0.5);
        for (let j = 0; j < B.length; j++) {
          if (j === i) continue;
          const o = B[j];
          const dx = b.p.x - o.p.x, dy = b.p.y - o.p.y, dz = b.p.z - o.p.z;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 < 25 && d2 > 1e-4) { const k = (25 - d2) / 25 * 6; st.x += dx * k; st.y += dy * k; st.z += dz * k; }
        }
        st.addScaledVector(this.tmp.copy(fl.target).sub(b.p).normalize(), 3.5);
        const gh = ground(b.p.x + b.v.x * 2.5, b.p.z + b.v.z * 2.5, time);
        if (b.p.y < gh + 22) st.y += (gh + 22 - b.p.y) * 1.2;
        const dx = b.p.x - ship.pos.x, dy = b.p.y - ship.pos.y, dz = b.p.z - ship.pos.z;
        const ds = Math.hypot(dx, dy, dz);
        if (ds < 80) { const k = (80 - ds) * 0.6 / ds; st.x += dx * k; st.y += Math.abs(dy) * k + 2; st.z += dz * k; }
        b.v.addScaledVector(st, dt);
        const sp = b.v.length();
        const tsp = clamp(sp, 12, ds < 80 ? 30 : 21);
        b.v.multiplyScalar(tsp / sp);
        b.p.addScaledVector(b.v, dt);
        const wantFlap = b.v.y > 0.8 || ds < 80 || ((time * 0.3 + i * 0.71) % 3) < 1.1 ? 1 : 0;
        b.flap += (wantFlap - b.flap) * Math.min(1, dt * 3);
        this.flapAttr.array[n] = b.flap;
        this.tmp.copy(b.p).add(b.v);
        this.m.lookAt(b.p, this.tmp, this.up);
        this.m.setPosition(b.p);
        this.mesh.setMatrixAt(n, this.m);
        n++;
      }
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.flapAttr.needsUpdate = true;
  }
}
