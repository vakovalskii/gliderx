// Low-res terrain height texture around the ship for the water shader.
//   R = terrain height (shallow tint, shore foam)
//   G = wave scale: 0 on land/shallows, 1 in open deep water, eroded + blurred so the swell
//       dies out over ~150 m toward any shore instead of standing up as a wall beside land.
// The same G field is sampled on the CPU (waveScale in world.js) so physics matches the GPU.
// Rebuilt incrementally (a few rows per frame) when the ship moves far enough.
import * as THREE from 'three';
import { height, setWaveScaleSampler } from './world.js';

const RES = 192, SPAN = 7000;
const CELL = SPAN / (RES - 1);

export function createDepthMap() {
  const data = new Uint16Array(RES * RES * 2);
  const hBack = new Float32Array(RES * RES);
  const tmp = new Float32Array(RES * RES), tmp2 = new Float32Array(RES * RES);
  let scale = null; // front CPU copy of G
  for (let i = 0; i < RES * RES; i++) { data[i * 2] = THREE.DataUtils.toHalfFloat(-200); data[i * 2 + 1] = THREE.DataUtils.toHalfFloat(1); }
  const tex = new THREE.DataTexture(data, RES, RES, THREE.RGFormat, THREE.HalfFloatType);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  const rect = new THREE.Vector4(-SPAN / 2, -SPAN / 2, SPAN, SPAN); // x0, z0, w, h
  const frontRect = { x0: 0, z0: 0 };
  let gen = null, cx = 1e9, cz = 1e9;

  // separable min (erode) / box (blur) passes on a RES x RES grid
  function pass(src, dst, r, op, horiz) {
    for (let j = 0; j < RES; j++) for (let i = 0; i < RES; i++) {
      let acc = op === 'min' ? 1e9 : 0, n = 0;
      for (let k = -r; k <= r; k++) {
        const ii = horiz ? i + k : i, jj = horiz ? j : j + k;
        if (ii < 0 || jj < 0 || ii >= RES || jj >= RES) continue;
        const v = src[jj * RES + ii];
        if (op === 'min') acc = Math.min(acc, v); else { acc += v; n++; }
      }
      dst[j * RES + i] = op === 'min' ? acc : acc / n;
    }
  }

  function build(rows) {
    for (let r = 0; r < rows && gen.row < RES; r++, gen.row++) {
      const j = gen.row;
      for (let i = 0; i < RES; i++) hBack[j * RES + i] = height(gen.x0 + i * CELL, gen.z0 + j * CELL);
    }
    if (gen.row >= RES) {
      for (let k = 0; k < tmp.length; k++) { const s = (-hBack[k] - 2) / 40; tmp[k] = s < 0 ? 0 : s > 1 ? 1 : s; }
      pass(tmp, tmp2, 2, 'min', true); pass(tmp2, tmp, 2, 'min', false);   // erode ~70 m
      pass(tmp, tmp2, 3, 'box', true); pass(tmp2, tmp, 3, 'box', false);   // blur ~110 m
      pass(tmp, tmp2, 2, 'box', true); pass(tmp2, tmp, 2, 'box', false);
      for (let k = 0; k < tmp.length; k++) {
        data[k * 2] = THREE.DataUtils.toHalfFloat(hBack[k]);
        data[k * 2 + 1] = THREE.DataUtils.toHalfFloat(tmp[k]);
      }
      scale = tmp.slice();
      tex.needsUpdate = true;
      rect.set(gen.x0, gen.z0, SPAN, SPAN);
      frontRect.x0 = gen.x0; frontRect.z0 = gen.z0;
      cx = gen.cx; cz = gen.cz;
      gen = null;
    }
  }

  // bilinear CPU sample of the wave scale (same as the GPU's LinearFilter, texel centres)
  setWaveScaleSampler((x, z) => {
    if (!scale) return null;
    const fx = (x - frontRect.x0) / SPAN * RES - 0.5, fz = (z - frontRect.z0) / SPAN * RES - 0.5;
    if (fx < 0 || fz < 0 || fx > RES - 1 || fz > RES - 1) return null;
    const i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j;
    const i1 = Math.min(i + 1, RES - 1), j1 = Math.min(j + 1, RES - 1);
    const a = scale[j * RES + i], b = scale[j * RES + i1], c = scale[j1 * RES + i], d = scale[j1 * RES + i1];
    return (a + (b - a) * tx) + ((c + (d - c) * tx) - (a + (b - a) * tx)) * tz;
  });

  return {
    tex, rect,
    update(x, z) {
      if (!gen && Math.hypot(x - cx, z - cz) > SPAN * 0.18) {
        const sx = Math.round(x / 50) * 50, sz = Math.round(z / 50) * 50;
        gen = { cx: sx, cz: sz, x0: sx - SPAN / 2, z0: sz - SPAN / 2, row: 0 };
      }
      if (gen) build(cx > 1e8 ? RES : 12);
    },
  };
}
