// The glider: model (mirror hull, folding wings, shock/vapour cones), flight physics (ekranoplan cushion,
// boost/mega-boost, hull heating, Mach), collisions with rock and water.
import * as THREE from 'three';
import { height, waterHeight, WATER_Y } from '../world/world.js';

// the hull rides on mean sea level, not on the wave surface: crests can be smashed through
const SEA = WATER_Y - 0.5;

const smooth = (a, b, x) => { let t = (x - a) / (b - a); t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const damp = (a, b, l, dt) => a + (b - a) * (1 - Math.exp(-l * dt));
const AX = new THREE.Vector3(1, 0, 0), AY = new THREE.Vector3(0, 1, 0), AZ = new THREE.Vector3(0, 0, 1);
const _q = new THREE.Quaternion();
const _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _cGreen = new THREE.Color(0.2, 1.0, 0.4);

export const CEIL_SOFT = 300;
export const CEIL_HARD = 500;

const flameVS = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const flameFS = /* glsl */ `
uniform vec3 uC; uniform float uI; uniform float uT; varying vec2 vUv;
void main(){
  float y = vUv.y;
  float body = pow(1.0 - y, 1.4);
  float core = pow(1.0 - y, 5.0);
  float flick = 0.8 + 0.2 * sin(uT * 70.0 + y * 24.0) * sin(uT * 31.0 + vUv.x * 12.0);
  vec3 c = mix(uC, vec3(1.0, 0.96, 0.9), core) * body * uI * flick * 5.0;
  gl_FragColor = vec4(c, clamp(body * uI, 0.0, 1.0));
}`;

function flame(radius, length, color, time) {
  const geo = new THREE.ConeGeometry(radius, length, 20, 1, true);
  geo.translate(0, length / 2, 0);
  const mat = new THREE.ShaderMaterial({
    vertexShader: flameVS,
    fragmentShader: flameFS,
    uniforms: { uC: { value: new THREE.Color(color) }, uI: { value: 0 }, uT: time },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const m = new THREE.Mesh(geo, mat);
  m.frustumCulled = false;
  return m;
}

function buildModel(time, envMap) {
  const root = new THREE.Group();
  // whole hull is a perfect mirror: plain cube-map reflection of the live probe.
  // (MeshStandardMaterial would re-run PMREM on the probe every update — tens of ms of GPU)
  const chrome = new THREE.MeshBasicMaterial({ color: 0xf2f3f6, envMap, reflectivity: 1, combine: THREE.MultiplyOperation });
  // skin heating: the mirror glows dull red -> orange -> yellow-white as the hull heats up (bloom picks it up)
  const uHeat = { value: 0 };
  chrome.onBeforeCompile = (sh) => {
    sh.uniforms.uHeat = uHeat;
    sh.fragmentShader = 'uniform float uHeat;\n' + sh.fragmentShader.replace('#include <dithering_fragment>', `
      float hk = smoothstep(0.25, 1.0, uHeat);
      vec3 hot = mix(vec3(0.55, 0.05, 0.0), mix(vec3(1.4, 0.45, 0.08), vec3(2.2, 1.7, 1.1), smoothstep(0.7, 1.0, uHeat)), smoothstep(0.3, 0.75, uHeat));
      gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * 0.35 + hot, hk * 0.85);
      #include <dithering_fragment>`);
  };
  const smoked = chrome;
  const glow = (c, i) => new THREE.MeshStandardMaterial({ color: 0x000000, emissive: c, emissiveIntensity: i });

  // fuselage: smooth teardrop lathe, nose to -Z
  const prof = [];
  const L = 12.5, N = 40;
  for (let i = 0; i <= N; i++) {
    const u = 0.06 + (i / N) * 0.94; // tail (truncated) -> nose
    const r = 1.05 * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.72)), 0.62);
    prof.push(new THREE.Vector2(Math.max(r, 0.002), -L / 2 + u * L));
  }
  prof.push(new THREE.Vector2(0, L / 2 + 0.01));
  prof.unshift(new THREE.Vector2(0, -L / 2 + 0.06 * L));
  const hullGeo = new THREE.LatheGeometry(prof, 48);
  hullGeo.rotateX(-Math.PI / 2);
  hullGeo.scale(1.15, 0.5, 1);
  root.add(new THREE.Mesh(hullGeo, chrome));

  // long glider-style wings with rounded edges, slight dihedral
  const SPAN = 8.6, DIH = 0.075, SW = 3.2; // SW: how far the tips sit behind the root (sweep)
  const tipY = (x) => Math.sin(DIH) * x;
  const ws = new THREE.Shape();
  ws.moveTo(0.3, -2.3);
  ws.quadraticCurveTo(2.8, -0.6, SPAN - 0.3, 1.55 + SW);
  ws.quadraticCurveTo(SPAN + 0.05, 1.7 + SW, SPAN, 2.25 + SW);
  ws.quadraticCurveTo(4.8, 2.7 + SW * 0.6, 0.3, 3.7);
  ws.closePath();
  const wingGeo = new THREE.ExtrudeGeometry(ws, { depth: 0.04, bevelEnabled: true, bevelThickness: 0.1, bevelSize: 0.14, bevelSegments: 5, curveSegments: 24 });
  wingGeo.rotateX(Math.PI / 2);
  wingGeo.translate(0, 0.02, 0);
  const wingMat = chrome.clone(); wingMat.side = THREE.DoubleSide;
  const wingR = new THREE.Mesh(wingGeo, wingMat);
  const wingL = new THREE.Mesh(wingGeo, wingMat);
  wingL.scale.x = -1;
  wingR.rotation.z = DIH; wingL.rotation.z = -DIH;
  // variable geometry: each wing hangs on a pivot at its root and folds back + down with speed
  const pivR = new THREE.Group(), pivL = new THREE.Group();
  pivR.position.set(0.3, 0.02, 0.2); wingR.position.set(-0.3, -0.02, -0.2); pivR.add(wingR);
  pivL.position.set(-0.3, 0.02, 0.2); wingL.position.set(0.3, -0.02, -0.2); pivL.add(wingL);
  root.add(pivR, pivL);

  // engine pods, faired into the hull
  const podGeo = new THREE.CapsuleGeometry(0.46, 3.4, 8, 24);
  podGeo.rotateX(Math.PI / 2);
  const ringGeo = new THREE.TorusGeometry(0.36, 0.07, 10, 28);
  const flames = {};
  const rings = [];
  for (const sx of [-1, 1]) {
    const pod = new THREE.Mesh(podGeo, smoked);
    pod.position.set(sx * 1.2, 0.0, 2.6);
    root.add(pod);
    const ring = new THREE.Mesh(ringGeo, glow(0xb040ff, 4));
    rings.push(ring.material);
    ring.position.set(sx * 1.2, 0.0, 4.72);
    root.add(ring);
    const f = flame(0.34, 4.6, 0xb040ff, time);
    f.rotation.x = Math.PI / 2;
    f.position.set(sx * 1.2, 0.0, 4.75);
    root.add(f);
    flames[sx < 0 ? 'mainL' : 'mainR'] = f;
  }

  // RCS / lift thrusters: kept as logic only (no visible parts on the hull)
  for (const [name, x, z, r] of [['FL', -1, -3.1, 0.78], ['RL', -1, 1.2, 1.6], ['FR', 1, -3.1, 0.78], ['RR', 1, 1.2, 1.6]]) {
    const f = flame(0.15, 2.0, 0x7fd8ff, time); // not added to the model: clean hull, logic keeps working
    f.rotation.z = x < 0 ? Math.PI / 2 : -Math.PI / 2;
    f.position.set(x * (r + 0.1), 0.04, z);
    flames['side' + name] = f;
  }

  // belly lift jets
  for (const [name, x, z] of [['liftL', -0.7, -0.8], ['liftR', 0.7, -0.8], ['liftB', 0, 2.4]]) {
    const f = flame(0.2, 2.6, 0x9fe4ff, time); // hidden, see above
    f.rotation.x = Math.PI;
    f.position.set(x, -0.5, z);
    flames[name] = f;
  }

  root.traverse((o) => {
    if (o.isMesh && !(o.material instanceof THREE.ShaderMaterial)) { o.castShadow = true; o.receiveShadow = false; }
  });
  // bow shock: a faint, rippling cone of compressed air ahead of the nose, grows with speed
  const shockGeo = new THREE.ConeGeometry(1, 1, 48, 1, true);
  shockGeo.translate(0, -0.5, 0); // apex at origin, opening toward -y
  const shockMat = new THREE.ShaderMaterial({
    uniforms: { uK: { value: 0 }, uT: time },
    vertexShader: `varying vec3 vN; varying vec3 vV; varying vec2 vUv;
      void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float uK; uniform float uT; varying vec3 vN; varying vec3 vV; varying vec2 vUv;
      void main(){
        float rim = pow(1.0 - abs(dot(vN, vV)), 2.5);
        float rip = 0.6 + 0.4 * sin(vUv.y * 40.0 - uT * 60.0) * sin(vUv.x * 31.4 + uT * 3.0);
        float fade = smoothstep(0.0, 0.25, 1.0 - vUv.y) * smoothstep(0.0, 0.5, vUv.y); // soft at apex and mouth
        float a = rim * rip * fade * uK * 0.55;
        gl_FragColor = vec4(vec3(0.9, 0.95, 1.0) * a, a);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const shock = new THREE.Mesh(shockGeo, shockMat);
  shock.rotation.x = -Math.PI / 2; // apex forward (-Z), mouth trailing back
  shock.position.set(0, 0, -L / 2 - 1.2);
  shock.scale.set(5, 14, 5);
  shock.frustumCulled = false;
  shock.renderOrder = 3;
  root.add(shock);

  // vapor cone (transonic condensation) around the rear of the hull
  const vaporGeo = new THREE.ConeGeometry(1, 1, 40, 1, true);
  vaporGeo.translate(0, -0.5, 0);
  const vaporMat = new THREE.ShaderMaterial({
    uniforms: { uK: { value: 0 }, uT: time },
    vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float uK; uniform float uT; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
      void main(){
        float cloud = n(vec2(vUv.x * 24.0, vUv.y * 6.0 - uT * 8.0)) * 0.6 + n(vec2(vUv.x * 60.0, vUv.y * 14.0 + uT * 5.0)) * 0.4;
        float body = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.55, vUv.y); // thick near the shock, fading back
        float face = 0.4 + 0.6 * abs(dot(vN, vV));
        float a = smoothstep(0.35, 0.8, cloud) * body * face * uK * 0.8;
        gl_FragColor = vec4(vec3(1.0) * a, a);
      }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
  const vapor = new THREE.Mesh(vaporGeo, vaporMat);
  vapor.rotation.x = -Math.PI / 2;
  vapor.position.set(0, 0, -1.0);
  vapor.scale.set(7.5, 10, 7.5);
  vapor.frustumCulled = false; vapor.renderOrder = 3; vapor.visible = false;
  root.add(vapor);

  return { root, flames, rings, shock, vapor, uHeat, wing: { pivR, pivL, wingR, wingL, tip: new THREE.Vector3(SPAN, 0, 2.1 + SW) }, wingTips: [new THREE.Vector3(-SPAN, tipY(SPAN), 2.1 + SW), new THREE.Vector3(SPAN, tipY(SPAN), 2.1 + SW)] };
}

export class Ship {
  constructor(time, envMap) {
    this.group = new THREE.Group();
    const m = buildModel(time, envMap);
    this.model = m.root;
    this.flames = m.flames;
    this.rings = m.rings;
    this.shock = m.shock;
    this.vapor = m.vapor;
    this.engCol = new THREE.Color();
    this.wingTips = m.wingTips;
    this.wing = m.wing; this.fold = 0;
    this.uHeat = m.uHeat; this.heat = 0; this.overheat = false;
    this.group.add(this.model);
    this.pos = new THREE.Vector3();
    this.yaw = 0; this.pitch = 0; this.roll = 0;
    this.yawVel = 0;
    this.speed = 50; this.vLat = 0; this.vUp = 0;
    this.flow = 0; this.wallL = 0; this.wallR = 0;
    this.agl = 50; this.aglWater = 50; this.overWater = false;
    this.shake = 0; this.impactCd = 0; this.impact = 0;
    this.fwd = new THREE.Vector3(0, 0, -1);
    this.right = new THREE.Vector3(1, 0, 0);
    this.thrust = { main: 0.5, FL: 0, FR: 0, RL: 0, RR: 0, lift: 0 };
    this.euler = new THREE.Euler(0, 0, 0, 'YXZ');
    this.wallL = 0; this.wallR = 0;
    this.hold = true;
    this.barrel = 0; this.barrelT = 1; this.barrelDir = 0;
    this.holdAlt = 14;
    this.hold = false; // free flight by default (T toggles assist)
    this.q = new THREE.Quaternion();
    this.up = new THREE.Vector3(0, 1, 0);
    this.pr = 0; this.rr = 0;
    this.assist = true; // G toggles the obstacle assist
    this.velH = new THREE.Vector3(); this.slip = 0; // horizontal velocity with inertia -> drift in turns
    this.underwater = false; this.diveEvent = 0; // +1 dive in, -1 breach out
    this.handsOff = 0;
  }

  place(x, y, z, yaw) {
    this.pos.set(x, y, z);
    this.yaw = yaw;
    this.q.setFromEuler(_e.set(0, yaw, 0));
    this.applyTransform(0);
  }

  update(dt, inp, time) {
    this._wdt = dt;
    const p = this.pos;
    const gT = height(p.x, p.z);
    const gW = waterHeight(p.x, p.z, time);
    const ground = Math.max(gT, SEA);
    const agl = p.y - ground;
    const air = 1 - smooth(CEIL_SOFT, CEIL_HARD, agl);

    // ground effect: the lower you fly, the faster you go
    this.groundBonus = clamp(1 - agl / 45, 0, 1);
    const ge = this.groundBonus * this.groundBonus * 45;
    let target = (inp.boost ? 200 + 330 * this.flow : 70 + 40 * this.flow) + ge;
    // MEGA-BOOST: hold boost at the 2000 km/h ceiling for 0.8 s -> a 4.5 s burst to 7..15k km/h
    this.megaEvent = 0;
    this.megaCd = Math.max(0, (this.megaCd || 0) - dt);
    // skin heating: friction heat grows with speed beyond ~1700 km/h, the mega-boost cooks the hull fast;
    // air cools it, low over water the spray cools it much faster, cutting a crest quenches it
    const heatIn = Math.max(0, this.speed - 480) / 6000;
    const nearSea = (this.overWater && this.aglWater < 15) ? 1 : 0;
    const coolK = Math.max(0.2, 1 - this.speed / 1200);
    const heatOut = (0.06 + 0.12 * nearSea + (this.cutting ? 0.3 : 0)) * coolK;
    this.heat = clamp(this.heat + (heatIn - heatOut * (0.3 + this.heat)) * dt, 0, 1);
    this.overheatEvent = 0;
    if (!this.overheat && this.heat >= 1) { this.overheat = true; this.overheatEvent = 1; this.megaT = 0; this.shake = Math.min(1.2, this.shake + 0.6); }
    if (this.overheat && this.heat < 0.45) { this.overheat = false; this.overheatEvent = -1; }
    if (this.overheat) target = 70 + 40 * this.flow + ge;   // boost locked until the hull cools
    if (inp.boost && !this.overheat && this.heat < 0.7 && this.speed > 540 && this.megaCd <= 0 && !(this.megaT > 0)) {
      this.megaCharge = (this.megaCharge || 0) + dt;
      if (this.megaCharge > 0.8) {
        this.megaT = 4.5; this.megaCd = 14; this.megaCharge = 0; this.megaEvent = 1;
        this.megaTop = 1950 + Math.random() * 2200;
      }
    } else this.megaCharge = 0;
    if (this.megaT > 0) {
      this.megaT -= dt;
      target = this.megaTop;
    }
    // mega intensity 0..1: snaps in, fades out with the speed
    this.mega = clamp((this.speed - 560) / 1400, 0, 1);
    if (this.underwater) target = inp.boost ? 75 : 42;
    this.speed = damp(this.speed, target, this.megaT > 0 ? 1.1 : this.speed > 600 ? 0.9 : inp.boost ? 0.75 : 0.45, dt);

    if (this.hold) {
      // ---- assist mode: yaw steering + automatic height over terrain ----
      const turnRate = 1.25 + 0.35 * clamp(this.speed / 60, 0, 1.5);
      this.yawVel = damp(this.yawVel, -inp.turn * turnRate, 7, dt);
      this.yaw += this.yawVel * dt;
      this.holdAlt = clamp(this.holdAlt + inp.pitch * (12 + this.holdAlt * 0.6) * dt, 3, CEIL_HARD);
      let gA = ground;
      for (const la of [0.3, 0.7, 1.2, 1.8]) {
        const d = this.speed * la;
        const gh = Math.max(height(p.x + this.fwd.x * d, p.z + this.fwd.z * d), 0);
        gA = Math.max(gA, gh - la * 4);
      }
      const err = gA + this.holdAlt - p.y;
      let tp = clamp(err / 32 - this.vUp * 0.02, -0.6, 0.75);
      if (agl > CEIL_SOFT && tp > 0) tp *= air;
      this.pitch = damp(this.pitch, tp, 3, dt);
      const cp = Math.cos(this.pitch);
      this.fwd.set(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp);
      this.right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
      this.up.set(0, 1, 0);
      const rollT = -inp.turn * 1.0 - inp.strafe * 0.35;
      this.roll = damp(this.roll, rollT, 6, dt);
    } else {
      // ---- free flight: real pitch and roll, turn by banking ----
      const agile = 1.45 - 0.4 * (this.fold || 0);   // spread wings turn hard, folded ones still steer
      const auth = clamp(this.speed / 70, 0.45, 1.15) * agile;
      this.pr = damp(this.pr, inp.pitch * 0.62 * auth, 2.2, dt);
      this.rr = damp(this.rr, -inp.turn * 1.9 * auth, 3.5, dt);
      _q.setFromAxisAngle(AX, this.pr * dt); this.q.multiply(_q);
      _q.setFromAxisAngle(AZ, this.rr * dt); this.q.multiply(_q);
      this.right.set(1, 0, 0).applyQuaternion(this.q);
      this.up.set(0, 1, 0).applyQuaternion(this.q);
      // banked lift pulls the nose around (coordinated turn)
      const bankTurn = this.right.y * 2.0 * clamp(60 / this.speed, 0.7, 1.4) * agile;
      _q.setFromAxisAngle(AY, bankTurn * dt); this.q.premultiply(_q);
      // hands off the roll -> gently level the wings (only when roughly upright)
      this.handsOff = Math.abs(inp.turn) < 0.05 ? this.handsOff + dt : 0;
      if (this.handsOff > 0.5 && this.up.y > 0.25 && this.barrelT >= 1) {
        const bank = Math.atan2(this.right.y, this.up.y);
        _q.setFromAxisAngle(AZ, -bank * 0.4 * dt); this.q.multiply(_q);
      }
      // thin air: the nose is pushed down near the ceiling
      this.fwd.set(0, 0, -1).applyQuaternion(this.q);
      if (agl > CEIL_SOFT && this.fwd.y > -0.2) {
        const k = (1 - air) * 1.4 + (agl > CEIL_HARD ? 1.2 : 0);
        _q.setFromAxisAngle(AX, -k * dt); this.q.multiply(_q);
      }
      this.q.normalize();
      this.fwd.set(0, 0, -1).applyQuaternion(this.q);
      this.right.set(1, 0, 0).applyQuaternion(this.q);
      this.up.set(0, 1, 0).applyQuaternion(this.q);
      this.yaw = Math.atan2(-this.fwd.x, -this.fwd.z);
      this.pitch = Math.asin(clamp(this.fwd.y, -1, 1));
      this.roll = Math.atan2(this.right.y, this.up.y);
      this.yawVel = bankTurn;
    }

    // obstacle assist: look ahead along the flight path, ease the nose up and away from rock
    this.danger = 0;
    if (!this.hold && this.assist) {
      let danger = 0, side = 0;
      for (const la of [0.3, 0.6, 1.0, 1.4]) {
        const d = this.speed * la;
        const ax = p.x + this.fwd.x * d, az = p.z + this.fwd.z * d, ay = p.y + this.fwd.y * d;
        const gh = height(ax, az); // water is never an obstacle
        const clr = ay - gh;
        if (clr < 6) {
          danger = Math.max(danger, (6 - clr) / (30 * la));
          const hl = height(ax - this.right.x * 45, az - this.right.z * 45);
          const hr = height(ax + this.right.x * 45, az + this.right.z * 45);
          side += (hl - hr) / la;
        }
      }
      danger = Math.min(danger, 1.2);
      this.danger = danger;
      if (danger > 0) {
        const rh = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
        _q.setFromAxisAngle(rh, danger * 0.7 * dt); this.q.premultiply(_q);
        const turnAway = -Math.sign(side) * Math.min(1, Math.abs(side) / 120) * danger * 0.3;
        _q.setFromAxisAngle(AY, turnAway * dt); this.q.premultiply(_q);
        this.q.normalize();
        this.fwd.set(0, 0, -1).applyQuaternion(this.q);
        this.right.set(1, 0, 0).applyQuaternion(this.q);
        this.up.set(0, 1, 0).applyQuaternion(this.q);
        this.yaw = Math.atan2(-this.fwd.x, -this.fwd.z);
        this.pitch = Math.asin(clamp(this.fwd.y, -1, 1));
      }
    }

    this.speed += -this.fwd.y * 9.8 * 0.55 * dt; // diving speeds you up, climbing costs speed
    this.speed = clamp(this.speed, 22, Math.max(560, this.megaTop || 0));

    let vy = this.fwd.y * this.speed;
    if (vy > 0) vy *= air;
    // ekranoplan: inside the ground-effect layer the wing "sits" on a cushion of air —
    // nose movements turn into gentle height changes instead of steep climbs/dives
    const pulling = inp.pitch > 0.3 || inp.lift;
    // cutting the water: push the nose down over the sea and the cushion lets the hull bite into the waves
    this.cutting = gW > gT + 3 && agl < 14 && (this.hold ? inp.pitch < -0.3 : inp.pitch < -0.3);
    const inGE = !this.underwater && agl < 40;
    // glued to the surface: nose movements barely change height unless you deliberately pull up
    if (inGE) vy *= pulling ? 0.6 + 0.4 * clamp(agl / 40, 0, 1) : 0.12 + 0.88 * clamp((agl - 10) / 30, 0, 1);

    this.vLat = damp(this.vLat, inp.strafe * 30, this.barrelT < 1 ? 1.2 : 3, dt);

    const lift = inp.lift ? 30 * air : 0;
    if (!this.underwater) this.vUp += (lift - 9.8 + 9.8 * Math.min(1, this.speed / 45) * (this.hold ? 1 : Math.max(0.15, this.up.y))) * dt;
    else this.vUp += (lift * 0.3 + 0.6) * dt;
    // ground cushion
    if (agl < 14 && !this.underwater) this.vUp += (14 - agl) * 1.3 * dt;
    if (inGE && !pulling) {
      // stiff, damped cushion: hugs ~3 m above water or rock, following every contour
      const kx = clamp(this.speed / 70, 0.5, 2.0);
      const pullIn = agl < 18 ? 1 : 1 - (agl - 18) / 22; // fades out toward the top of the layer
      // the real surface under the hull: wave crest or rock, whichever is higher (smoothed swell, not chop)
      const surf = Math.max(gT, this.underwater ? -1e9 : gW);
      const aS = p.y - surf;
      const overSea = gW > gT + 1;
      const tgt = this.cutting ? -1.6 : overSea ? 10 : 3; // over the sea ride 10 m up; S = keel into the crest
      this.vUp += ((tgt - aS) * 5.0 * kx * pullIn - this.vUp * 3.2) * dt;
    }
    if (agl > CEIL_HARD) this.vUp -= (6 + (agl - CEIL_HARD) * 0.3) * dt;
    this.vUp *= Math.exp(-1.1 * dt);

    const px0 = p.x, pz0 = p.z, py0 = p.y;
    // the hull keeps its momentum: velocity swings toward the nose with limited grip,
    // so hard turns slide outward (more grip low over water/ground thanks to ground effect)
    const wantX = this.fwd.x * this.speed + this.right.x * this.vLat, wantZ = this.fwd.z * this.speed + this.right.z * this.vLat;
    if (this.velH.lengthSq() === 0) this.velH.set(wantX, 0, wantZ);
    const grip = this.underwater ? 4 : 4.5 + 2 * this.groundBonus;
    const kg = 1 - Math.exp(-grip * dt);
    this.velH.x += (wantX - this.velH.x) * kg;
    this.velH.z += (wantZ - this.velH.z) * kg;
    const vl = Math.hypot(this.velH.x, this.velH.z) || 1, fl = Math.hypot(this.fwd.x, this.fwd.z) || 1;
    const sinSlip = (this.velH.x * this.fwd.z - this.velH.z * this.fwd.x) / (vl * fl); // + = sliding to the right
    this.slip = Math.asin(clamp(sinSlip, -1, 1));
    this.speed *= 1 - Math.min(0.5, Math.abs(this.slip) * 0.35) * dt; // sliding scrubs speed
    p.x += this.velH.x * dt;
    p.z += this.velH.z * dt;
    p.y += (vy + this.vUp) * dt;

    // collision with rock / water surface
    this.impactCd -= dt;
    this.impact = 0;
    const g2T = height(p.x, p.z);
    const g2W = waterHeight(p.x, p.z, time);
    const g2 = g2T; // rock only: water is handled softly below
    const minC = 2.6;
    // hull probes: nose, tail, both wing tips — rock must not cut through any of them
    let partPen = 0;
    for (const [a, b] of [[5.5, 0], [-4.5, 0], [1.5, 8.2], [1.5, -8.2], [0.5, 4.5], [0.5, -4.5]]) {
      const wx = p.x + this.fwd.x * a + this.right.x * b, wz = p.z + this.fwd.z * a + this.right.z * b;
      const wy = p.y + this.fwd.y * a + this.right.y * b;
      partPen = Math.max(partPen, height(wx, wz) + 1.4 - wy);
    }
    // water is not a floor: the hull planes on it like a seaplane/ekranoplan —
    // a soft, damped push back up plus drag, never a hard bounce
    if (!this.underwater && g2T < SEA) {
      const wPen = (this.cutting ? gW - 2.2 : gW + 9) - p.y; // floor ~10 m above the real wave surface (except a deliberate cut)
      if (wPen > 0) {
        this.vUp += (wPen * 26 - this.vUp * 6) * dt;
        p.y += Math.min(wPen, wPen * 4 * dt + 0.02); // ease out, don't snap
        this.submerge = Math.max(this.submerge || 0, Math.min(1, wPen / 2.5));
      }
    }
    const centerPen = g2 + minC - p.y;
    if (centerPen > 0 || partPen > 0) {
      const pen = Math.max(centerPen, partPen);
      p.y += pen;
      if (this.vUp < 0) this.vUp = 0;
      // how steep is the rock we ran into, along our motion?
      const fx = this.fwd.x, fz = this.fwd.z, fl = Math.hypot(fx, fz) || 1;
      const slope = (height(p.x + (fx / fl) * 3, p.z + (fz / fl) * 3) - g2T) / 3;
      const rockHit = g2T > SEA;
      if (rockHit && (slope > 1.1 || pen > 4)) {
        // wall: don't climb it, glance off along it
        p.x = px0; p.z = pz0; p.y = Math.max(py0, Math.max(height(px0, pz0), SEA) + minC);
        const e = 2;
        const gx = height(px0 + e, pz0) - height(px0 - e, pz0), gz = height(px0, pz0 + e) - height(px0, pz0 - e);
        const cr = this.fwd.x * gz - this.fwd.z * gx; // which way the wall faces relative to us
        const turn = (cr > 0 ? 1 : -1) * 0.35; // wall on the right -> turn left
        if (this.hold) this.yaw += turn;
        else { _q.setFromAxisAngle(AY, turn); this.q.premultiply(_q); }
        this.vLat *= -0.3;
        this.velH.set(this.fwd.x, 0, this.fwd.z).normalize().multiplyScalar(this.speed * 0.7);
      }
      const wallSlam = rockHit && (slope > 1.1 || pen > 4);
      if (!wallSlam && pen > 0) { this.vUp = Math.max(this.vUp, 0); this.vUp += pen * 6 * dt * 60 * 0.05; } // flat ground: no bounce, just ride up
      if (wallSlam && (pen > 1.6 || vy < -14) && this.impactCd <= 0) {
        this.impact = clamp(pen / 5 + 0.3, 0.3, 1);
        this.speed *= 0.88;
        this.vUp = 4;
        this.shake = Math.min(1.2, this.shake + this.impact);
        this.flow *= 0.7;
        if (this.hold) this.pitch = Math.max(this.pitch, 0.18);
        else if (this.fwd.y < 0.15) { _q.setFromAxisAngle(AX, 0.22); this.q.multiply(_q); }
        this.impactCd = 0.35;
      }
    }

    // no diving: the hull always stays above the sea (soft water contact above)
    this.diveEvent = 0;
    this.underwater = false;

    // smashing through waves: inside a crest the water drags, lifts and shakes the hull
    this.waveHit = 0;
    const sub = g2W - (p.y - 1.0); // how deep the hull is inside the wave
    this.submerge = g2W > g2T && !this.underwater ? clamp(sub / 4, 0, 1) : 0;
    if (this.submerge > 0) {
      // hydrodynamic drag ~ rho * v^2 * wetted area: water is ~800x denser than air,
      // so even a short cut through a crest costs a lot of speed at high velocity
      // only real immersion (hull actually inside the crest) costs speed, and modestly
      const wet = Math.max(0, sub - 1.5);
      // a deliberate knife-cut is streamlined (keel first): a third of the drag, and it feeds the flow
      if (wet > 0) this.speed = Math.max(60, this.speed - (this.cutting ? 0.8e-4 : 2.5e-4) * Math.min(wet, 4) * this.speed * this.speed * dt);
      if (this.cutting) this.flow = Math.min(1, this.flow + 0.35 * dt);
      this.vUp += (8 + Math.min(sub, 6) * 3) * this.submerge * dt * 2.0;
      this.shake = Math.max(this.shake, 0.25 + 0.7 * this.submerge);
      this.waveHit = (this.prevSub || 0) < 0.05 ? Math.min(1, 0.55 + sub / 5) : 0.3 * this.submerge;
      this.flow = Math.min(1, this.flow + 0.15 * dt);
    }
    this.prevSub = this.submerge;
    // Mach: speed of sound ~343 m/s at sea level
    this.mach = this.speed / 343;
    this.boom = (this.prevMach || 0) < 1 && this.mach >= 1 ? 1 : 0; // crossing the barrier
    this.prevMach = this.mach;
    if (this.boom) this.shake = Math.min(1.5, this.shake + 1.2);
    if (this.diveEvent) this.waveHit = 1;
    this.depth = this.underwater ? g2W - p.y : 0;
    this.agl = p.y - Math.max(g2T, g2W); // height above whatever is below: water surface or rock
    this.overWater = g2W > g2T;
    this.aglWater = p.y - g2W;
    this.groundY = g2;

    // flow: low, fast, between walls
    const sL = height(p.x - this.right.x * 24, p.z - this.right.z * 24);
    const sR = height(p.x + this.right.x * 24, p.z + this.right.z * 24);
    this.wallL = sL > p.y - 4 ? 1 : 0;
    this.wallR = sR > p.y - 4 ? 1 : 0;
    const low = clamp(1 - this.agl / 30, 0, 1);
    const walls = (this.wallL + this.wallR) * 0.5;
    const gain = (low * 0.7 + walls * 0.9) * clamp(this.speed / 60, 0, 1.6);
    this.flow = clamp(this.flow + gain * dt * 0.13 - dt * 0.035, 0, 1);

    // barrel roll: full 360 with a sideways hop
    if (inp.roll && this.barrelT >= 1) { this.barrelT = 0; this.barrelDir = inp.roll; this.vLat += inp.roll * 32; this.vUp += 3; }
    if (this.barrelT < 1) {
      this.barrelT = Math.min(1, this.barrelT + dt / 0.75);
      const e = this.barrelT < 0.5 ? 2 * this.barrelT * this.barrelT : 1 - Math.pow(-2 * this.barrelT + 2, 2) / 2;
      this.barrel = -this.barrelDir * Math.PI * 2 * e;
    } else this.barrel = 0;
    this.shake = Math.max(0, this.shake - dt * 1.8);

    // thrusters
    const T = this.thrust;
    const turn = inp.turn, st = inp.strafe;
    T.main = damp(T.main, 0.45 + (inp.boost ? 0.85 : 0) + this.flow * 0.25, 6, dt);
    const br = this.barrelT < 0.35 ? this.barrelDir : 0;
    T.FL = damp(T.FL, Math.max(turn, 0) * 0.8 + Math.max(st, 0) + Math.max(br, 0), 12, dt);
    T.RR = damp(T.RR, Math.max(turn, 0) * 0.8 + Math.max(-st, 0) + Math.max(-br, 0), 12, dt);
    T.FR = damp(T.FR, Math.max(-turn, 0) * 0.8 + Math.max(-st, 0) + Math.max(-br, 0), 12, dt);
    T.RL = damp(T.RL, Math.max(-turn, 0) * 0.8 + Math.max(st, 0) + Math.max(br, 0), 12, dt);
    T.lift = damp(T.lift, inp.lift ? 1 * (0.35 + 0.65 * air) : 0, 10, dt);

    this.applyTransform(time);
  }

  // wings fold back and down into a cone around the fuselage as speed builds
  updateWings(dt) {
    const want = clamp((this.speed - 110) / 320, 0, 1);
    this.fold += (want - this.fold) * (1 - Math.exp(-1.8 * (dt || 0.016)));
    const f = this.fold * this.fold * (3 - 2 * this.fold);
    const sweep = 0.04 + 0.5 * f;    // extra sweep: ~2 deg spread -> ~31 deg tucked (tips stay apart, no crossing)
    const droop = 0.05 + 0.3 * f;    // anhedral: ~3 deg -> ~20 deg down
    const W = this.wing;
    W.pivR.rotation.set(0, -sweep, -droop);
    W.pivL.rotation.set(0, sweep, droop);
    // wingtip trail points follow the folded tips
    for (const [i, piv, wing] of [[1, W.pivR, W.wingR], [0, W.pivL, W.wingL]]) {
      piv.updateMatrix(); wing.updateMatrix();
      this.wingTips[i].copy(W.tip).applyMatrix4(wing.matrix).applyMatrix4(piv.matrix);
    }
  }

  applyTransform(time) {
    this.updateWings(this._wdt);
    if (this.uHeat) this.uHeat.value = this.heat;
    this.group.position.copy(this.pos);
    if (this.hold) this.q.setFromEuler(_e.set(this.pitch, this.yaw, this.roll));
    _q.setFromAxisAngle(AZ, this.barrel);
    this.group.quaternion.copy(this.q).multiply(_q);
    // small idle wobble
    this.model.position.y = Math.sin(time * 1.7) * 0.08;
    this.model.rotation.z = Math.sin(time * 1.1) * 0.012;

    const F = this.flames, T = this.thrust;
    const set = (f, v, len = 1) => {
      f.visible = v > 0.02;
      f.material.uniforms.uI.value = v;
      f.scale.set(0.7 + 0.3 * v, (0.25 + 0.95 * v) * len, 0.7 + 0.3 * v);
    };
    // engine colour follows the flow: purple -> green
    this.engCol.setRGB(0.69, 0.25, 1.0).lerp(_cGreen, this.flow);
    F.mainL.material.uniforms.uC.value.copy(this.engCol);
    F.mainR.material.uniforms.uC.value.copy(this.engCol);
    for (const m of this.rings) m.emissive.copy(this.engCol);
    // Mach cone: half-angle mu = asin(1/M) above M=1; below it, only a vapor cone near the barrier
    const M = this.speed / 343;
    const sk = M >= 1 ? Math.min(1, 0.45 + (M - 1) * 1.2) : 0;
    this.shock.material.uniforms.uK.value = sk;
    this.shock.visible = sk > 0.01;
    if (sk > 0) {
      const mu = Math.asin(1 / Math.max(M, 1.0001));
      const len = 30;
      const rad = Math.min(len * Math.tan(mu), 40);
      this.shock.scale.set(rad, len, rad);
    }
    // Prandtl-Glauert condensation: a white vapor cone hugging the hull around M 0.85..1.05
    const vk = Math.max(0, 1 - Math.abs(M - 0.96) / 0.1);
    this.vapor.material.uniforms.uK.value = vk;
    this.vapor.visible = vk > 0.01;
    set(F.mainL, T.main, 1); set(F.mainR, T.main, 1);
    set(F.sideFL, T.FL); set(F.sideFR, T.FR); set(F.sideRL, T.RL); set(F.sideRR, T.RR);
    set(F.liftL, T.lift); set(F.liftR, T.lift); set(F.liftB, T.lift);
  }
}
