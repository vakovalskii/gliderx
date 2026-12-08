// GliderX — composition root: creates the modules and runs the frame loop.
// Module map: docs/README.md
import * as THREE from 'three';
import { params, FPS_CAP } from './core/config.js';
import { createRenderer, createPost } from './core/renderer.js';
import { ground, info } from './world/world.js';
import { createSky, sunDir, sunCol } from './world/sky.js';
import { Terrain, makeTerrainMaterial } from './world/terrain.js';
import { makeWater } from './world/water.js';
import { OceanSim, defaultOceanParams } from './world/ocean/OceanSim.js';
import { makeClouds } from './world/clouds.js';
import { makeSupernova } from './world/supernova.js';
import { createRogues } from './world/rogue.js';
import { createDepthMap } from './world/depthmap.js';
import { ROGUES } from './world/world.js';
import { Ship } from './ship/ship.js';
import { createEffects } from './fx/effects.js';
import { Birds } from './life/birds.js';
import { createUnderwater } from './life/underwater.js';
import { under } from './core/shared.js';
import { waterHeight } from './world/world.js';
import { Audio } from './audio/audio.js';
import { Minimap } from './ui/minimap.js';
import { createHud } from './ui/hud.js';
import { createInput, NO_INPUT } from './game/input.js';
import { createChaseCamera } from './game/camera.js';
import { findSpawn } from './game/spawn.js';
import { autopilotInput } from './game/autopilot.js';
import { QUALITY } from './core/config.js';

// ---------- core ----------
const renderer = createRenderer();
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.3, 40000);
const time = { value: 0 };
const post = createPost(renderer, scene, camera, time);

// ---------- world ----------
const sky = createSky(renderer, scene);
const terrain = new Terrain(scene, makeTerrainMaterial(sky.skyCube, time));
const water = makeWater(sky.skyCube, sunDir, new THREE.Vector3(sunCol.r * 1.6, sunCol.g * 1.6, sunCol.b * 1.6), time);
// FFT ocean (Tessendorf, 4 cascades): chop, normals, roughness and foam on top of our analytic swell
const ocean = new OceanSim(renderer, Object.assign(defaultOceanParams(), {
  windSpeed: 8, windDirection: 27, fetchKm: 260, choppiness: 1.0, foamRecovery: 0.6,
  swellScale: 0.5, swellDirection: 10, minK: (2 * Math.PI) / 70, // waves longer than 70 m belong to the analytic swell
}));
scene.add(water.mesh);
const clouds = makeClouds(sky.skyCube, sunDir, new THREE.Vector3(sunCol.r * 1.4, sunCol.g * 1.4, sunCol.b * 1.4), time);
scene.add(clouds.mesh);
const nova = makeSupernova(sunDir, time);
scene.add(nova.mesh);
const birds = new Birds(scene, time);
const rogues = createRogues();
const depthMap = createDepthMap();
water.setDepth(depthMap.tex, depthMap.rect);
const sea = createUnderwater(scene, time);

// ---------- ship (mirror hull uses a live reflection probe) ----------
const probeRT = new THREE.WebGLCubeRenderTarget(QUALITY === 'high' ? 192 : 112, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
const probe = new THREE.CubeCamera(1.5, 40000, probeRT);
// layer 1 = expensive or tiny things the hull reflection doesn't need
const FX_LAYER = 1;
camera.layers.enable(FX_LAYER);
for (const c of probe.children) c.layers.set(0);
const ship = new Ship(time, probeRT.texture);
scene.add(ship.group);
const sp = findSpawn(sunDir);
ship.place(sp.x, ground(sp.x, sp.z, 0) + 14, sp.z, sp.yaw);
ship.update(0.0001, NO_INPUT, 0);

// ---------- fx, audio, ui, control ----------
const fx = createEffects(scene, sunCol, sunDir);
const audio = new Audio();
const minimap = new Minimap(document.getElementById('minimap'));
const hud = createHud();
const chase = createChaseCamera(camera);
let started = false;
let autopilot = params.has('autopilot');
const input = createInput(renderer.domElement, () => started);
input.on('KeyM', () => audio.toggleMusic());
input.on('KeyN', () => audio.playNext());
audio.onTrack = (title, author) => hud.toast(`♪ ${title} — ${author}`);
input.on('KeyH', () => hud.toggle());
input.on('KeyT', () => { ship.hold = !ship.hold; });
input.on('KeyG', () => { ship.assist = !ship.assist; });
input.on('KeyP', () => { autopilot = !autopilot; ship.hold = autopilot; });
if (autopilot) ship.hold = true;

function begin() {
  if (started) return;
  started = true;
  hud.showFlight();
  audio.start();
}
hud.onStart(begin);
addEventListener('keydown', (e) => { if (!started && terrain.progress() > 0.6 && (e.code === 'Enter' || e.code === 'Space')) begin(); });
if (params.has('autostart')) setTimeout(begin, 1500);

// ---------- loop ----------
const clock = new THREE.Timer();
let mmT = 0, probeFrame = 0, fpsAcc = 0, fpsN = 0, wet = 0;
const underBg = new THREE.Color();
const sunScr = new THREE.Vector3();

// ?prof: per-section CPU time (ms, smoothed) in window.__prof
const PROF = params.has('prof');
const prof = (window.__prof = {});
let pT = 0;
const P = PROF ? (name) => { const n = performance.now(); if (name) prof[name] = (prof[name] || 0) * 0.95 + (n - pT) * 0.05; pT = n; } : () => {};

let lastF = 0;
function frame(now) {
  // frame cap: skip this vsync if we're ahead of the target interval
  if (FPS_CAP > 0 && now - lastF < 1000 / FPS_CAP - 2) { requestAnimationFrame(frame); return; }
  lastF = now;
  P();
  clock.update();
  const dt = Math.min(clock.getDelta(), 1 / 20);
  time.value += dt;
  const t = time.value;

  input.tick(dt);
  terrain.update(ship.pos.x, ship.pos.z);
  P('terrain');
  if (!started) hud.loading(terrain.progress());

  let inp = NO_INPUT;
  if (started) {
    const kb = input.read();
    inp = autopilot ? autopilotInput(ship, minimap.path, kb) : kb;
    // at mega-boost speeds a frame covers 60+ m: substep so we can't tunnel through rock
    const steps = ship.speed > 600 ? Math.min(8, Math.ceil(ship.speed * dt / 25)) : 1;
    let boom = 0, megaEv = 0, waveHit = 0, heatEv = 0;
    for (let i = 0; i < steps; i++) {
      ship.update(dt / steps, inp, t - dt + dt * (i + 1) / steps);
      boom ||= ship.boom; megaEv ||= ship.megaEvent; heatEv ||= ship.overheatEvent; waveHit = Math.max(waveHit, ship.waveHit);
    }
    ship.boom = boom; ship.megaEvent = megaEv; ship.overheatEvent = heatEv; ship.waveHit = waveHit;
    chase.follow(ship, dt, t, input.keys.has('KeyC'));
  } else {
    ship.applyTransform(t);
    chase.orbit(ship, dt);
  }
  ship.group.updateMatrixWorld(true);
  P('ship');

  sky.update(camera, ship.pos, t);
  depthMap.update(ship.pos.x, ship.pos.z);
  P('depthmap');
  if (started) rogues.update(dt, ship);
  water.syncRogues(ROGUES, ship.pos.x, ship.pos.z, t);
  ocean.update(dt);
  water.setOcean(ocean);
  renderer.setRenderTarget(null);
  P('oceanFFT');
  water.follow(ship.pos.x, ship.pos.z);
  water.bow(ship.pos.x, ship.pos.z, ship.fwd.x, ship.fwd.z,
    started && ship.overWater && !ship.underwater ? Math.max(0, 1 - ship.aglWater / 14) * Math.min(1, ship.speed / 220) : 0,
    started ? ship.mach : 0, ship.aglWater);
  if (started && ship.overWater) water.wake(ship.pos.x, ship.pos.z, t, Math.max(Math.max(0, 1 - ship.aglWater / 12) * Math.min(1.3, ship.speed / 60), (ship.submerge || 0) * 3), dt);
  clouds.follow(camera.position.x, camera.position.z);
  nova.follow(camera);
  P('misc');

  if (started) fx.emit(ship, inp, t, dt, audio);
  fx.update(dt, camera, post.dpr);
  P('fx');
  birds.update(dt, ship, t);
  P('birds');
  sea.update(dt, ship, t);
  P('sealife');

  // underwater: swap the sky for water, fog/shafts/muffle come from the shared uniform
  const camUnder = camera.position.y < waterHeight(camera.position.x, camera.position.z, t) - 0.3;
  under.value = camUnder ? 1 : 0;
  water.mat.side = camUnder ? THREE.DoubleSide : THREE.FrontSide; // from above only the top faces matter
  sky.sky.visible = clouds.mesh.visible = nova.mesh.visible = !camUnder;
  if (camUnder) {
    const k = Math.min(1, Math.max(0, 1 + camera.position.y / 45));
    underBg.setRGB(0.003 + 0.027 * k, 0.025 + 0.145 * k, 0.035 + 0.155 * k);
    scene.background = underBg;
  } else scene.background = null;
  post.grade.uniforms.uUnder.value = under.value;
  if (camUnder) {
    // where the sun shines from, projected (refraction lifts it toward the zenith)
    sunScr.copy(sunDir).setY(Math.max(sunDir.y, 0.6)).normalize().multiplyScalar(1000).add(camera.position).project(camera);
    post.grade.uniforms.uSunUV.value.set(sunScr.x * 0.5 + 0.5, Math.max(sunScr.y * 0.5 + 0.5, 1.05));
  }

  // live reflections for the chrome hull, every 3rd frame
  if (probeFrame++ % 4 === 0) {
    ship.group.visible = false;
    probe.position.copy(ship.pos);
    probe.updateMatrixWorld(true);
    probe.update(renderer, scene);
    ship.group.visible = true;
  }
  P('probe');

  if (started) {
    audio.update({
      speed: ship.speed, agl: ship.agl, flow: ship.flow, main: ship.thrust.main,
      sideL: ship.thrust.FL + ship.thrust.RL, sideR: ship.thrust.FR + ship.thrust.RR, lift: ship.thrust.lift,
      spray: ship.overWater ? Math.max(0, Math.min(1, 1 - ship.aglWater / 22)) : 0,
      agl: ship.agl, salt: info.salt > 0.4, aglWater: ship.aglWater, submerge: ship.submerge, slip: ship.slip, waterH: ship.pos.y - ship.aglWater, walls: (ship.wallL + ship.wallR) * 0.5, gload: Math.abs(ship.pr || 0) * 1.6 + Math.abs(ship.yawVel || 0) * 0.5, boost: inp.boost, under: under.value > 0.5, overWater: ship.overWater, roll: inp.roll, mega: ship.mega,
    });
    if (ship.boom) { audio.impact(1); audio.whoosh(1.4); hud.toast('Звуковой барьер · M 1.0'); }
    if (ship.overheatEvent > 0) { audio.impact(0.8); hud.toast('ПЕРЕГРЕВ КОРПУСА · форсаж заблокирован — остудись у воды'); }
    if (ship.overheatEvent < 0) hud.toast('Корпус остыл · форсаж доступен');
    if (ship.megaEvent) { audio.impact(1); audio.whoosh(2); hud.toast(`МЕГАФОРСАЖ · до ${Math.round(ship.megaTop * 3.6 / 100) * 100} км/ч`); }
    mmT += dt; if (mmT > 0.05) { minimap.update(mmT, ship, birds.flocks); mmT = 0; }
  P('minimap');
    hud.update(ship, autopilot);
    post.grade.uniforms.uFlow.value = ship.flow;
    post.grade.uniforms.uSpeed.value = Math.max(0, Math.min(1.4, (ship.speed - 60) / 130)) + 1.8 * ship.mega;
    wet = Math.max(wet * Math.exp(-1.6 * dt), ship.waveHit > 0.5 ? ship.waveHit * 0.6 : 0); // only a real crest hit wets the lens
    post.grade.uniforms.uWet.value = wet;
  }
  P('audio+hud');

  fpsAcc += dt; fpsN++;
  if (fpsAcc > 0.5) {
    const fps = fpsN / fpsAcc;
    if (started) post.adapt(fps);
    hud.fps(fps, post.dpr);
    window.__fps = fps;
    fpsAcc = 0; fpsN = 0;
  }

  if (params.has('nopost')) renderer.render(scene, camera); else post.composer.render(dt);
  P('render');
  requestAnimationFrame(frame);
}
// expensive / small stuff stays out of the hull reflection probe
nova.mesh.layers.set(FX_LAYER);
for (const m of sea.meshes) m.layers.set(FX_LAYER);
clouds.mesh.layers.set(FX_LAYER);
birds.mesh.layers.set(FX_LAYER);
scene.traverse((o) => { if (o.isPoints || (o.material && o.material.uniforms && o.material.uniforms.aA)) o.layers.set(FX_LAYER); });
window.__game = { ship, terrain, camera, scene, renderer, post, water, audio };
requestAnimationFrame(frame);
