// GPU point particles (soft sprites stretched into streaks along velocity) with partial buffer updates.
import * as THREE from 'three';

const vs = /* glsl */ `
attribute float aSize;
attribute float aAlpha;
attribute vec3 aColor;
attribute float aSeed;
attribute vec3 aVel;
uniform float uScale;
uniform vec3 uCamVel;
uniform vec2 uRes;
uniform float uStreak;
varying vec2 vDir;
varying float vStretch;
uniform vec3 uSunDir;
varying float vA;
varying vec3 vC;
varying float vSeed;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float base = min(aSize * uScale / max(-mv.z, 0.1), 28.0);
  // motion streak: screen-space velocity relative to the camera over ~1/30 s
  vec4 p2 = projectionMatrix * (mv + viewMatrix * vec4((aVel - uCamVel) * 0.033, 0.0));
  vec2 d = (p2.xy / p2.w - gl_Position.xy / gl_Position.w) * uRes * 0.5;
  float len = length(d);
  vStretch = uStreak > 0.0 ? clamp(1.0 + len / max(base, 1.0), 1.0, 7.0) : 1.0;
  vDir = len > 1e-3 ? d / len : vec2(1.0, 0.0);
  gl_PointSize = min(base * vStretch, 34.0);
  vA = aAlpha * smoothstep(4.0, 16.0, -mv.z); // nothing right on the lens: reads as bokeh blobs vSeed = aSeed;
  vec3 wp = (modelMatrix * vec4(position, 1.0)).xyz;
  float fwdScatter = pow(max(dot(normalize(wp - cameraPosition), uSunDir), 0.0), 5.0);
  vC = aColor * (1.0 + 2.2 * fwdScatter);
}`;
const fs = /* glsl */ `
varying float vA; varying vec3 vC; varying float vSeed;
varying vec2 vDir; varying float vStretch;
uniform float uSoft;
float hh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float nn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(hh(i), hh(i+vec2(1,0)), f.x), mix(hh(i+vec2(0,1)), hh(i+vec2(1,1)), f.x), f.y); }
void main(){
  vec2 c = gl_PointCoord - 0.5;
  c.y = -c.y; // point coords run downward, screen y up
  // elongate along the motion direction: thin droplet streaks instead of round puffs
  float along = dot(c, vDir), perp = dot(c, vec2(-vDir.y, vDir.x));
  c = vec2(along, perp * vStretch);
  float an = vSeed * 6.2831 * step(vStretch, 1.5);
  c = mat2(cos(an), -sin(an), sin(an), cos(an)) * c;
  float d = length(c);
  float n = nn(c * 5.0 + vSeed * 37.0) * 0.65 + nn(c * 11.0 - vSeed * 13.0) * 0.35;
  float a = exp(-d * d * 10.0) * smoothstep(0.5, 0.3, d);
  a *= uSoft > 0.0 ? smoothstep(0.2, 0.75, n + 0.45 - d) : 1.0;
  a *= vA;
  if (a < 0.003) discard;
  gl_FragColor = vec4(vC, a);
}`;

export class Particles {
  constructor(scene, max, additive = false) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.size0 = new Float32Array(max);
    this.grow = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.alpha0 = new Float32Array(max);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.seed = new Float32Array(max);
    for (let i = 0; i < max; i++) this.seed[i] = Math.random();
    this.next = 0;
    const geo = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage);
    this.aSize = new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage);
    this.aAlpha = new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.aPos);
    geo.setAttribute('aColor', this.aCol);
    geo.setAttribute('aSize', this.aSize);
    geo.setAttribute('aAlpha', this.aAlpha);
    geo.setAttribute('aSeed', new THREE.BufferAttribute(this.seed, 1));
    this.aVel = new THREE.BufferAttribute(this.vel, 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aVel', this.aVel);
    this.uniforms = { uScale: { value: 800 }, uSoft: { value: additive ? 0.0 : 0.15 }, uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uCamVel: { value: new THREE.Vector3() }, uRes: { value: new THREE.Vector2(1920, 1080) }, uStreak: { value: 1 } };
    this.mat = new THREE.ShaderMaterial({
      vertexShader: vs, fragmentShader: fs, uniforms: this.uniforms,
      transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 2;
    scene.add(this.points);
  }

  emit(x, y, z, vx, vy, vz, r, g, b, size, grow, alpha, life, grav, drag) {
    const i = this.next; this.next = (this.next + 1) % this.max;
    const k = i * 3;
    this.pos[k] = x; this.pos[k + 1] = y; this.pos[k + 2] = z;
    this.vel[k] = vx; this.vel[k + 1] = vy; this.vel[k + 2] = vz;
    this.col[k] = r; this.col[k + 1] = g; this.col[k + 2] = b;
    this.size[i] = size; this.size0[i] = size; this.grow[i] = grow;
    this.alpha0[i] = alpha; this.alpha[i] = alpha;
    this.life[i] = life; this.maxLife[i] = life;
    this.grav[i] = grav; this.drag[i] = drag;
  }

  update(dt) {
    let alive = 0, hi = -1;
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) { if (this.alpha[i] !== 0) this.alpha[i] = 0; continue; }
      alive++; hi = i;
      this.life[i] -= dt;
      const k = i * 3;
      const dr = Math.exp(-this.drag[i] * dt);
      this.vel[k] *= dr; this.vel[k + 1] = this.vel[k + 1] * dr - this.grav[i] * dt; this.vel[k + 2] *= dr;
      this.pos[k] += this.vel[k] * dt; this.pos[k + 1] += this.vel[k + 1] * dt; this.pos[k + 2] += this.vel[k + 2] * dt;
      const t = 1 - this.life[i] / this.maxLife[i];
      this.size[i] = this.size0[i] * (1 + this.grow[i] * t);
      this.alpha[i] = this.alpha0[i] * (1 - t) * Math.min(1, t * 8);
    }
    this.alive = alive;
    this.points.visible = alive > 0;
    // upload only up to the highest live slot (+ the slots that just died this frame) and draw only those
    const n = Math.min(this.max, Math.max(hi + 1, this.lastN || 0));
    this.lastN = hi + 1;
    for (const a of [this.aPos, this.aCol, this.aSize, this.aAlpha, this.aVel]) {
      a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true;
    }
    this.points.geometry.setDrawRange(0, n);
  }
}
