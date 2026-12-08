// Sea surface: FFT cascades + analytic swell, bow wave/trough, Mach footprint, wake, foam and shore.
import * as THREE from 'three';
import { WAVE_DATA } from './world.js';
import { NOISE_GLSL, FOG_PARS } from '../core/glsl.js';
import { under } from '../core/shared.js';

const AMP_SUM = WAVE_DATA.reduce((s, w) => s + w[3], 0);

const waveGLSL = /* glsl */ `
uniform float uTime;
float wave(vec2 p, vec2 d, float wl, float amp, inout vec2 g){
  float k = 6.2831853 / wl;
  float c = sqrt(9.8 * wl / 6.2831853);
  float ph = dot(d, p) * k + uTime * c * k;
  float e = exp(sin(ph) - 1.0);
  g += d * k * amp * e * cos(ph);
  return amp * e;
}
uniform vec4 uRogueA[3]; // cx, cz, dirX, dirZ
uniform vec2 uRogueB[3]; // height, halfLength
float rogue(vec2 p){
  float h = 0.0;
  for (int i = 0; i < 3; i++){
    if (uRogueB[i].x <= 0.0) continue;
    vec2 q = p - uRogueA[i].xy;
    float u = dot(q, uRogueA[i].zw);
    float v = dot(q, vec2(-uRogueA[i].w, uRogueA[i].z));
    float prof = u > 0.0 ? exp(-u * u / (34.0 * 34.0)) : exp(-u * u / (110.0 * 110.0));
    h += uRogueB[i].x * prof * exp(-pow(v / uRogueB[i].y, 4.0));
  }
  return h;
}
uniform sampler2D uDepth;
uniform vec4 uDepthRect;
float waveScale(vec2 p){
  vec2 uv = (p - uDepthRect.xy) / uDepthRect.zw;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 1.0;
  return texture2D(uDepth, uv).g; // eroded + blurred: swell fades out toward shores
}
float terrainAt(vec2 p){
  vec2 uv = (p - uDepthRect.xy) / uDepthRect.zw;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return -200.0;
  return texture2D(uDepth, uv).r;
}
float bigWaves0(vec2 p, inout vec2 g);
float bigWaves(vec2 p, inout vec2 g){
  float s = waveScale(p);
  if (s <= 0.0) return 0.0;
  vec2 gl = vec2(0.0);
  float h = bigWaves0(p, gl);
  g += gl * s;
  return h * s;
}
float bigWaves0(vec2 p, inout vec2 g){
  float h = 0.0;
  {
    float r0 = rogue(p);
    if (r0 > 0.01) { g += vec2(rogue(p + vec2(1.0, 0.0)) - r0, rogue(p + vec2(0.0, 1.0)) - r0); h += r0; }
  }
  ${WAVE_DATA.map(([dx, dz, wl, a]) => `h += wave(p, vec2(${dx.toFixed(3)}, ${dz.toFixed(3)}), ${wl.toFixed(1)}, ${a.toFixed(3)}, g);`).join('\n  ')}
  return h - ${(AMP_SUM * 0.45).toFixed(4)};
}
`;

const FFT = /* glsl */ `
// Tessendorf FFT cascades (ocean/OceanSim.js): disp = (dx, dy, dz, jacobian), slope = (sx, sz, sx², sz²)
uniform sampler2D uD0, uD1, uD2, uS0, uS1, uS2, uS3;
uniform vec4 uLen;
uniform float uFFT;
`;

const BOW = /* glsl */ `
// the ship's air cushion pressing the sea: a trough under/ahead of the hull and a bow crest pushed in front
uniform vec4 uBow;   // ship x, z, forward x, forward z
uniform float uBowK; // 0..1 strength (speed x closeness to water)
uniform vec2 uMach;  // M, ship height above the sea
// Mach cone (half-angle mu) meeting the sea: points behind the ship where along*tan(mu) = sqrt(lat^2 + h^2)
float shockAt(vec2 p){
  if (uMach.x < 1.0) return 0.0;
  vec2 q = p - uBow.xy;
  float x = -dot(q, uBow.zw);                       // distance behind the ship
  if (x <= 0.0) return 0.0;
  float y = dot(q, vec2(-uBow.w, uBow.z));
  float tm = tan(asin(1.0 / uMach.x));
  float d = x * tm - sqrt(y * y + uMach.y * uMach.y); // 0 on the footprint
  float band = exp(-d * d / 2.5);
  float strength = min(1.0, (uMach.x - 1.0) * 2.5 + 0.3) * 12.0 / (12.0 + uMach.y); // weaker when flying high
  return band * strength * exp(-x / 500.0);
}
float bowAt(vec2 p, out float crest){
  crest = 0.0;
  if (uBowK <= 0.01) return 0.0;
  vec2 q = p - uBow.xy;
  float u = dot(q, uBow.zw), v = dot(q, vec2(-uBow.w, uBow.z));
  float len = 26.0 + 40.0 * uBowK;                    // the faster, the further the pressure reaches
  float trough = exp(-pow((u - len * 0.3) / (len * 0.45), 2.0) - pow(v / 10.0, 2.0));
  crest = exp(-pow((u - len * 0.85) / (3.0 + 4.0 * uBowK), 2.0) - pow(v / (12.0 + 10.0 * uBowK), 2.0));
  // the crest bends back at the sides like a bow wave
  crest = max(crest, exp(-pow((u - len * 0.85 + abs(v) * 0.9) / 3.5, 2.0)) * exp(-pow(v / 22.0, 2.0)) * step(10.0, abs(v)) * 0.7);
  crest *= uBowK; trough *= uBowK;
  return -trough * 2.2 + crest * 1.3;
}
`;

const WAKE = /* glsl */ `
#define WAKE_N 48
uniform vec4 uWake[WAKE_N]; // x, z, birth time, strength
uniform vec3 uWakeC;      // ship x, z, active flag
// expanding rings from every point the hull touched: their envelope is a Kelvin-like V wake
void wakeAt(vec2 p, out float foam, out float depress, out vec2 grad){
  foam = 0.0; depress = 0.0; grad = vec2(0.0);
  if (uWakeC.z < 0.5 || length(p - uWakeC.xy) > 420.0) return; // cheap early-out
  for (int i = 0; i < WAKE_N; i++){
    vec4 w = uWake[i];
    if (w.w <= 0.0) continue;
    float age = uTime - w.z;
    if (age < 0.0 || age > 6.0) continue;
    vec2 dv = p - w.xy;
    float r = 1.5 + age * 7.0;                  // ring radius grows with the wave speed
    float reach = r + 6.0 + age * 3.0;
    if (dot(dv, dv) > reach * reach) continue;  // this ring can't touch p: skip the math
    float d = length(dv);
    float fade = w.w * (1.0 - age / 6.0);
    float ring = exp(-pow((d - r) / (0.9 + age * 0.5), 2.0));
    float core = exp(-pow(d / (2.5 + age * 1.6), 2.0));  // churned water right behind the hull
    foam = max(foam, (core * 0.9 + ring * 0.55) * fade);
    depress += core * fade * exp(-age * 1.5);
    grad += (dv / max(d, 0.001)) * ring * fade * 0.9 * cos((d - r) * 1.4);
  }
}
`;

const vs = /* glsl */ `
${waveGLSL}
${FFT}
${BOW}
${WAKE}
varying vec3 vW;
varying vec2 vXZ;
varying float vFs;
varying float vH;
void main(){
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vec2 g = vec2(0.0);
  float h = bigWaves(wp.xz, g);
  // gerstner-style horizontal chop: vertices crowd into the crests
  wp.xz += g * 4.0;
  vXZ = wp.xz;
  // FFT chop: band-limited by distance (mip) so far vertices don't swim
  float fs = uFFT * (0.2 + 0.8 * waveScale(wp.xz));
  vFs = fs;
  vec2 rel = abs(position.xz) / 5200.0;
  float cell = 2.3 * 5200.0 * pow(max(max(rel.x, rel.y), 1e-4), 1.3 / 2.3) * (2.0 / 300.0);
  // filter each cascade to ~2 texels per vertex cell so crests don't shimmer as the grid slides
  vec3 lod = log2(cell * 2.0 * 256.0 / uLen.xyz) + 1.0;
  vec3 dd = textureLod(uD0, vXZ / uLen.x, max(lod.x, 0.0)).xyz
          + textureLod(uD1, vXZ / uLen.y, max(lod.y, 0.0)).xyz;
  dd.y *= 0.6; // physics only knows the analytic swell: keep FFT heights modest
  wp.xyz += dd * fs;
  float wf, wd; vec2 wg;
  wakeAt(wp.xz, wf, wd, wg);
  float bc;
  wp.y += h - wd * 2.4 + bowAt(wp.xz, bc) - shockAt(wp.xz) * 0.6;   // hull trench, air cushion, shock footprint
  vW = wp.xyz;
  vH = h;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const fs = /* glsl */ `
${waveGLSL}
${FFT}
${BOW}
${WAKE}
${NOISE_GLSL}
${FOG_PARS}
uniform vec3 uSunDir;
uniform vec3 uSunCol;
varying vec3 vW;
varying vec2 vXZ;
varying float vFs;
varying float vH;
void main(){
  vec3 toCam = cameraPosition - vW;
  float dist = length(toCam);
  vec3 V = toCam / dist;
  vec2 g = vec2(0.0);
  float h = bigWaves(vW.xz, g);
  // FFT slopes (mipmapped -> naturally band-limited) + their variance as roughness
  vec4 s0 = texture2D(uS0, vXZ / uLen.x), s1 = texture2D(uS1, vXZ / uLen.y);
  vec4 s2 = texture2D(uS2, vXZ / uLen.z), s3 = texture2D(uS3, vXZ / uLen.w);
  float fs2 = vFs * vFs;
  g += (s0.xy + s1.xy + s2.xy + s3.xy) * vFs;
  vec2 variance = (max(s0.zw - s0.xy * s0.xy, 0.0) + max(s1.zw - s1.xy * s1.xy, 0.0)
                 + max(s2.zw - s2.xy * s2.xy, 0.0) + max(s3.zw - s3.xy * s3.xy, 0.0)) * fs2;
  float rough = clamp(variance.x + variance.y + 0.002, 0.0, 0.5);
  // folding surface (Jacobian < 1) -> whitecaps
  float jac = texture2D(uD0, vXZ / uLen.x).w + texture2D(uD1, vXZ / uLen.y).w + texture2D(uD2, vXZ / uLen.z).w - 2.0;
  float fftFoam = clamp((0.45 - jac) * 1.6, 0.0, 1.0) * clamp(vFs * 1.2, 0.0, 1.0);
  float wFoam, wDep; vec2 wGrad;
  wakeAt(vW.xz, wFoam, wDep, wGrad);
  g += wGrad;
  vec3 N = normalize(vec3(-g.x, 1.0, -g.y));

  if (uUnder > 0.5) { // only when the camera is actually underwater (a tall wave above the camera is not 'below')
    // seen from below: bright Snell's window overhead, total internal reflection around it
    vec3 up = -V; // view ray, pointing up toward the surface
    vec3 Nb = -N;
    vec3 tr = refract(up, Nb, 1.33); // water -> air; zero vector = total internal reflection
    float win = dot(tr, tr) > 0.0 ? smoothstep(0.55, 0.75, up.y) : 0.0;
    vec3 skyIn = textureLod(uSky, normalize(vec3(tr.x, max(tr.y, 0.05), tr.z)), 1.5).rgb * 1.2;
    skyIn += uSunCol * pow(max(dot(normalize(tr + 1e-4), uSunDir), 0.0), 60.0) * 6.0;
    vec3 tir = underColor(vW.y - 6.0) * 1.4;
    vec3 colB = mix(tir, skyIn, win);
    colB = applyFog(colB, vW);
    gl_FragColor = vec4(colB, 1.0);
    return;
  }

  float fres = 0.02 + 0.98 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
  vec3 R = reflect(-V, N);
  R.y = max(abs(R.y), 0.05);
  vec3 refl = textureLod(uSky, R, 1.0).rgb;
  // sun lobe widens with sub-pixel roughness (LEAN-style): sharp on calm water, a broad glitter path on chop
  float sp = clamp(2.0 / max(rough, 1e-3), 30.0, 900.0);
  float spec = pow(max(dot(R, uSunDir), 0.0), sp) * sp * 0.022;

  float crest = clamp(vH / 6.0, 0.0, 1.2);
  vec3 deep = vec3(0.002, 0.018, 0.035);
  vec3 sss = vec3(0.02, 0.24, 0.22);
  float ndl = max(dot(N, uSunDir), 0.0) * 0.6 + 0.4;
  vec3 body = mix(deep, sss, crest * 0.6 + 0.1) * uSunCol * ndl * 0.6;
  vec2 vh = normalize(-V.xz + 1e-4);
  vec2 sh = normalize(uSunDir.xz + 1e-4);
  body += sss * pow(max(dot(vh, sh), 0.0), 3.0) * crest * 1.6 * uSunCol;

  // depth: turquoise over shallows (you can see the floor), navy over the deep
  float wd = vW.y - terrainAt(vW.xz);
  float shallow = 1.0 - smoothstep(1.5, 28.0, wd);
  vec3 lagoon = vec3(0.05, 0.42, 0.40) * (uSunCol * 0.45 + 0.25);
  body = mix(body, lagoon, shallow * 0.85);
  vec3 col = mix(body, refl, fres) + uSunCol * spec;
  // sun glitter: tiny facets flashing along the sun path
  vec2 gc = vW.xz * 7.0;
  float gs = hash3(vec3(floor(gc), floor(uTime * 9.0)));
  float gdot = smoothstep(0.3, 0.0, length(fract(gc) - 0.5));
  float glit = step(0.992, gs) * gdot * pow(max(dot(R, uSunDir), 0.0), 30.0) * exp(-dist / 700.0) * smoothstep(15.0, 60.0, dist);
  col += uSunCol * glit * 10.0;
  float fn = vnoise(vec3(vW.xz * 0.18, uTime * 0.25)) * 0.55 + vnoise(vec3(vW.xz * 0.9, uTime * 0.6)) * 0.45;
  // whitecaps on steep crests + streaky foam left behind on the back of the swell
  float steep = length(g);
  float foam = smoothstep(0.55, 0.95, crest) * smoothstep(0.35, 0.75, fn);
  foam = max(foam, fftFoam * smoothstep(0.3, 0.7, fn + fftFoam * 0.3) * 0.85);
  foam = max(foam, smoothstep(0.55, 1.1, steep) * smoothstep(0.5, 0.8, fn) * 0.8);
  foam = max(foam, smoothstep(0.3, 0.6, crest) * smoothstep(0.72, 0.9, vnoise(vec3(vW.xz * vec2(0.9, 0.25), uTime * 0.2))) * 0.35);
  col = mix(col, vec3(0.75) * (uSunCol * 0.5 + 0.35), foam * 0.8);
  float wakeFoam = 0.0;
  if (wFoam > 0.01) {
    float wn = vnoise(vec3(vW.xz * 0.9, uTime * 1.5)) * 0.6 + fn * 0.4;
    wakeFoam = wFoam * smoothstep(0.25, 0.65, wn + wFoam * 0.4);
  }
  col = mix(col, vec3(0.85) * (uSunCol * 0.5 + 0.4), clamp(wakeFoam, 0.0, 0.95));
  float bowCrest; bowAt(vXZ, bowCrest);
  float shockLine = shockAt(vXZ);
  bowCrest = max(bowCrest, shockLine * 0.9);
  float bowFoam = bowCrest * smoothstep(0.25, 0.7, fn + bowCrest * 0.4);
  col = mix(col, vec3(0.9) * (uSunCol * 0.5 + 0.4), clamp(bowFoam, 0.0, 0.9));
  wakeFoam = max(wakeFoam, bowFoam);
  foam = max(foam, wakeFoam);
  // shore break: a churning white line where water meets land
  float shore = wd < 0.9 ? smoothstep(0.9, 0.1, wd) * 0.6 * smoothstep(0.35, 0.7, vnoise(vec3(vW.xz * 0.25, uTime * 0.7)) + 0.25 * sin(uTime * 1.3 + wd * 3.0)) : 0.0;
  col = mix(col, vec3(0.9) * (uSunCol * 0.5 + 0.4), shore * 0.85);
  foam = max(foam, shore);
  float alpha = clamp(1.0 - shallow * 0.45 * (1.0 - fres) + foam, 0.0, 1.0);
  col = applyFog(col, vW);
  gl_FragColor = vec4(col, alpha);
}
`;

export function makeWater(skyCube, sunDir, sunCol, timeUniform) {
  // dense near the ship, coarse toward the horizon (big swell needs fine verts up close)
  const geo = new THREE.PlaneGeometry(2, 2, 300, 300);
  geo.rotateX(-Math.PI / 2);
  const pa = geo.attributes.position;
  const R = 5200;
  for (let i = 0; i < pa.count; i++) {
    const x = pa.getX(i), z = pa.getZ(i);
    pa.setX(i, Math.sign(x) * Math.pow(Math.abs(x), 2.3) * R);
    pa.setZ(i, Math.sign(z) * Math.pow(Math.abs(z), 2.3) * R);
  }
  const mat = new THREE.ShaderMaterial({
    vertexShader: vs,
    fragmentShader: fs,
    uniforms: {
      uTime: timeUniform,
      uSky: { value: skyCube },
      uFogDensity: { value: 0.00055 },
      uUnder: under,
      uSunDir: { value: sunDir },
      uSunCol: { value: sunCol },
      uWake: { value: Array.from({ length: 48 }, () => new THREE.Vector4(0, 0, -100, 0)) },
      uWakeC: { value: new THREE.Vector3(0, 0, 0) },
      uDepth: { value: null },
      uDepthRect: { value: new THREE.Vector4(0, 0, 1, 1) },
      uRogueA: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] },
      uRogueB: { value: [new THREE.Vector2(), new THREE.Vector2(), new THREE.Vector2()] },
      uD0: { value: null }, uD1: { value: null }, uD2: { value: null },
      uS0: { value: null }, uS1: { value: null }, uS2: { value: null }, uS3: { value: null },
      uLen: { value: new THREE.Vector4(600, 85, 12, 2.1) },
      uFFT: { value: 0 },
      uBow: { value: new THREE.Vector4(0, 0, 0, -1) }, uBowK: { value: 0 }, uMach: { value: new THREE.Vector2(0, 50) },
    },
    transparent: true,
    depthWrite: true,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  let wakeIdx = 0, wakeT = 0;
  return {
    mesh, mat,
    /** drop a wake point under the hull (strength 0..1) */
    wake(x, z, t, strength, dt) {
      wakeT -= dt;
      if (wakeT > 0 || strength <= 0.02) return;
      wakeT = 0.09;
      mat.uniforms.uWake.value[wakeIdx].set(x, z, t, strength);
      wakeIdx = (wakeIdx + 1) % 48;
    },
    /** hook the FFT ocean; call after every sim.update (it ping-pongs its targets) */
    setOcean(sim) {
      const u = mat.uniforms;
      u.uD0.value = sim.displacement[0]; u.uD1.value = sim.displacement[1]; u.uD2.value = sim.displacement[2];
      u.uS0.value = sim.slope[0]; u.uS1.value = sim.slope[1]; u.uS2.value = sim.slope[2]; u.uS3.value = sim.slope[3];
      u.uLen.value.set(...sim.lengths);
      u.uFFT.value = 1;
    },
    /** the ship's air cushion on the water (strength 0..1) */
    bow(x, z, fx, fz, k, mach = 0, h = 50) {
      mat.uniforms.uMach.value.set(mach, Math.max(0, h));
      const l = Math.hypot(fx, fz) || 1;
      mat.uniforms.uBow.value.set(x, z, fx / l, fz / l);
      mat.uniforms.uBowK.value += (k - mat.uniforms.uBowK.value) * 0.1;
    },
    setDepth(tex, rect) { mat.uniforms.uDepth.value = tex; mat.uniforms.uDepthRect.value = rect; },
    syncRogues(R, sx, sz, t) {
      for (let i = 0; i < 3; i++) {
        mat.uniforms.uRogueA.value[i].set(R[i][0], R[i][1], R[i][2], R[i][3]);
        mat.uniforms.uRogueB.value[i].set(R[i][4], R[i][5]);
      }
      // wake shading only while a recent wake point exists
      const recent = mat.uniforms.uWake.value.some((w) => w.w > 0 && t - w.z < 6);
      mat.uniforms.uWakeC.value.set(sx, sz, recent ? 1 : 0);
    },
    follow(x, z) {
      mesh.position.set(Math.round(x / 8) * 8, 0, Math.round(z / 8) * 8);
    },
  };
}
