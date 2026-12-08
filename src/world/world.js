// The world function: one source of truth for terrain height, canyon network,
// water surface and vertex colours. Used by the terrain workers and by physics.
import { makeNoise } from './noise.js';

const N1 = makeNoise(1337);
const N2 = makeNoise(4242);
const N3 = makeNoise(777);
const N4 = makeNoise(9001);

export const WATER_Y = 0;
export const CHUNK = 400;

const smooth = (a, b, x) => {
  let t = (x - a) / (b - a);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return t * t * (3 - 2 * t);
};
const lerp = (a, b, t) => a + (b - a) * t;

function fbm(n, x, z, oct) {
  let s = 0, a = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { s += a * n(x * f, z * f); f *= 2.03; a *= 0.5; }
  return s;
}

// Distance-like value to the nearest canyon centreline. Canyons are zero
// contours of noise, so they are continuous, branch and never end.
export function canyonD(x, z) {
  const wx = x + 320 * N1(x * 0.00035 + 11.3, z * 0.00035 - 4.1);
  const wz = z + 320 * N1(x * 0.00035 - 7.7, z * 0.00035 + 9.2);
  const c1 = Math.abs(N2(wx * 0.00045, wz * 0.00045));
  const c2 = Math.abs(N3(wx * 0.0011 + 31.7, wz * 0.0011 - 12.9)) * 1.05;
  const gate = N4(x * 0.0003 + 3.3, z * 0.0003 - 8.1);
  const d2 = c2 + smooth(0.35, 0.1, gate) * 0.8; // side canyons only in some regions
  return Math.min(c1, d2);
}

export const info = { t: 0, layer: 0, salt: 0 };

// --- stratigraphy: horizontal rock layers, hard ones form cliffs, soft ones slopes ---
// [thickness m, hardness 0..1]
const STRATA = [
  [22, 0.3], [62, 0.95], [34, 0.4], [54, 0.85], [26, 0.3], [72, 0.95], [40, 0.5], [50, 0.9],
];
const LAYER_BASE = [];
const LAYER_T = [];
const LAYER_H = [];
{
  let y = -12;
  for (let i = 0; i < 40; i++) {
    const [t, hd] = STRATA[i % STRATA.length];
    LAYER_BASE.push(y); LAYER_T.push(t); LAYER_H.push(hd);
    y += t;
  }
}
export function layerOf(h) {
  let i = 0;
  while (i < LAYER_BASE.length - 1 && h >= LAYER_BASE[i + 1]) i++;
  return i;
}
// remap a smooth height to a stepped profile: talus slope -> cliff -> bench
function strata(h) {
  if (h <= LAYER_BASE[0]) return h;
  const i = layerOf(h);
  const T = LAYER_T[i], hd = LAYER_H[i];
  const r = Math.min(1, (h - LAYER_BASE[i]) / T);
  const talusEnd = 0.55 - 0.35 * hd;     // soft layers: long slopes
  const cliffEnd = talusEnd + 0.12 + 0.18 * (1 - hd);
  const talusH = 0.45 - 0.3 * hd;
  let g;
  if (r < talusEnd) g = talusH * Math.pow(r / talusEnd, 1.6);
  else if (r < cliffEnd) g = talusH + (1 - talusH) * smooth(0, 1, (r - talusEnd) / (cliffEnd - talusEnd));
  else g = 1;
  return LAYER_BASE[i] + T * g;
}

export function height(x, z) {
  const d = canyonD(x, z);
  const wn = N4(x * 0.0004 + 5.1, z * 0.0004 + 5.7) * 0.5 + 0.5;
  // gorge country: large zones where the land rises high and the canyons cut wide and deep;
  // everywhere else the plateau stays low so the sky dominates
  const gorge = smooth(0.12, 0.42, N2(x * 0.00011 + 31.7, z * 0.00011 - 12.3));
  const w = (0.2 + 0.2 * wn) * (1 + 0.6 * gorge); // gorges are wider

  // eroded rims: a few big side gullies, not pleats
  const rag = N1(x * 0.0055, z * 0.0055) * 0.03 + (0.4 - Math.abs(N2(x * 0.011, z * 0.011))) * 0.022 + N3(x * 0.03, z * 0.03) * 0.004;
  let t = (d + rag - w * 0.38) / (w * 0.62);
  t = t < 0 ? 0 : t > 1 ? 1 : t;

  // plateau: broad undulation; strata turn it into mesas and benches
  const pl = lerp(14 + 7 * fbm(N3, x * 0.0005, z * 0.0005, 3) + 4 * N4(x * 0.0018, z * 0.0018),
                   75 + 25 * fbm(N3, x * 0.0005, z * 0.0005, 3) + 9 * N4(x * 0.0018, z * 0.0018), gorge); // lower mesas: more sky, closer rims

  const floor = -8 + 3 * N2(x * 0.003, z * 0.003);
  let hr = floor + (pl - floor) * Math.pow(t, 0.8);

  // big buttes standing in wide canyons
  if (t < 0.75 && wn > 0.4) {
    const sp = N1(x * 0.0042 + 77, z * 0.0042 - 31);
    if (sp > 0.32) { // more buttes standing in the canyons
      const k = Math.min(1, (sp - 0.32) / 0.25);
      const tall = (pl - floor) * (0.45 + 0.2 * N3(x * 0.002, z * 0.002)) * smooth(0.4, 0.8, wn) * (1 - t / 0.75);
      hr = Math.max(hr, floor + tall * Math.pow(k, 0.6));
    }
  }

  const und = 6 * N4(x * 0.0009, z * 0.0009);
  let h = strata(hr + und) - und;

  // fine rock relief, mostly on the walls
  const rd = (1 - Math.abs(N3(x * 0.025, z * 0.025))) * 2.0 + N1(x * 0.08, z * 0.08) * 0.8;
  h += rd * (0.2 + 0.8 * Math.min(1, t * (1 - t) * 4));

  // open sea regions with cliff coasts
  const m = fbm(N1, x * 0.00016 + 100, z * 0.00016 - 50, 3);
  const sea = smooth(0.0, -0.09, m); // bigger seas
  // salt flats: a white dry pan stretching beyond the shore, just above the waterline
  const salt = smooth(0.16, 0.07, m) * (1 - sea);
  info.salt = salt;
  if (salt > 0) h = lerp(h, 1.4 + 0.35 * N3(x * 0.004, z * 0.004) + 0.15 * N1(x * 0.03, z * 0.03), salt);
  // the sea floor keeps the drowned canyon land: submerged mesas (~25 m down) and deep gorges (~100 m)
  if (sea > 0) h = lerp(h, 0.35 * h - 100 + 5 * N2(x * 0.003, z * 0.003), sea);

  info.t = t;
  return h;
}

// --- water (must match the GLSL in water.js) ---
const WAVES = [
  // dirX, dirZ, wavelength, amplitude
  [0.894, 0.447, 340, 7.0], // long ocean swell
  [0.6, 0.8, 190, 3.0],
  [0.958, -0.287, 85, 1.8],
  // shorter waves come from the FFT ocean (ocean/OceanSim.js) — GPU only, visual chop
];
export const WAVE_DATA = WAVES;
const AMP_SUM = WAVES.reduce((s, w) => s + w[3], 0);
// rogue waves: lone walls of water that travel across the sea
// each: [cx, cz, dirX, dirZ, height, halfLength] — updated by world/rogue.js, read here and in the water shader
export const ROGUES = [[0, 0, 1, 0, 0, 1], [0, 0, 1, 0, 0, 1], [0, 0, 1, 0, 0, 1]];
export function rogueHeight(x, z) {
  let h = 0;
  for (const [cx, cz, dx, dz, H, L] of ROGUES) {
    if (H <= 0) continue;
    const u = (x - cx) * dx + (z - cz) * dz; // along travel: + is the steep front
    const v = -(x - cx) * dz + (z - cz) * dx;
    const prof = u > 0 ? Math.exp(-(u * u) / (34 * 34)) : Math.exp(-(u * u) / (110 * 110));
    const span = Math.exp(-Math.pow(v / L, 4));
    h += H * prof * span;
  }
  return h;
}

// waves grow with water depth: calm in rivers/shallows, none over land
// wave scale comes from the depth map's eroded+blurred field (same data the GPU sees);
// before it is built / outside it, fall back to local depth
let waveScaleSampler = null;
export function setWaveScaleSampler(f) { waveScaleSampler = f; }
export function waveScale(x, z) {
  const v = waveScaleSampler?.(x, z);
  if (v != null) return v;
  const s = (-height(x, z) - 2) / 40;
  return s < 0 ? 0 : s > 1 ? 1 : s;
}

export function waterHeight(x, z, time) {
  const s = waveScale(x, z);
  if (s <= 0) return WATER_Y;
  let h = rogueHeight(x, z);
  for (const [dx, dz, wl, a] of WAVES) {
    const k = (2 * Math.PI) / wl;
    const c = Math.sqrt((9.8 * wl) / (2 * Math.PI));
    h += a * Math.exp(Math.sin((dx * x + dz * z) * k + time * c * k) - 1);
  }
  return WATER_Y + (h - AMP_SUM * 0.45) * s;
}

export function ground(x, z, time) {
  return Math.max(height(x, z), waterHeight(x, z, time));
}

// --- colours (linear) ---
const L = (r, g, b) => [Math.pow(r, 2.2), Math.pow(g, 2.2), Math.pow(b, 2.2)];
// one colour per stratum, cycling: cream caprock, red ledges, grey-red cliff, green-grey shale...
const LAYER_COL = [
  L(0.48, 0.47, 0.4),  // green-grey shale (soft)
  L(0.62, 0.42, 0.33), // grey-red limestone cliff
  L(0.66, 0.33, 0.2),  // red slope
  L(0.72, 0.4, 0.24),  // red ledges
  L(0.58, 0.26, 0.16), // deep red shale
  L(0.88, 0.8, 0.66),  // white sandstone cliff
  L(0.74, 0.6, 0.44),  // tan slope
  L(0.84, 0.74, 0.58), // cream cliff
  L(0.55, 0.3, 0.2),
  L(0.8, 0.52, 0.3),   // orange cliff
  L(0.62, 0.5, 0.38),
  L(0.86, 0.68, 0.5),
  L(0.6, 0.36, 0.24),
  L(0.9, 0.84, 0.72),
];
const SOIL = L(0.62, 0.5, 0.36);
const SCRUB = L(0.3, 0.33, 0.2);
const WET = L(0.26, 0.21, 0.16);

const SALT = L(0.8, 0.77, 0.71), SALT2 = L(0.64, 0.57, 0.49);
export function colorAt(x, z, h, ny, t, out, salt = 0) {
  const und = 6 * N4(x * 0.0009, z * 0.0009);
  const hu = h + und;
  const li = layerOf(hu);
  const c = LAYER_COL[li % LAYER_COL.length];
  const up = LAYER_COL[(li + 1) % LAYER_COL.length];
  // soft 4 m transition into the next layer's colour: no per-vertex saw-teeth along boundaries
  const top = LAYER_BASE[li] + LAYER_T[li];
  const kb = smooth(top - 4, top, hu) * 0.5;
  let r = lerp(c[0], up[0], kb), g = lerp(c[1], up[1], kb), b = lerp(c[2], up[2], kb);
  if (li > 0) {
    const dn = LAYER_COL[(li - 1) % LAYER_COL.length];
    const kd = smooth(LAYER_BASE[li] + 4, LAYER_BASE[li], hu) * 0.5;
    r = lerp(r, dn[0], kd); g = lerp(g, dn[1], kd); b = lerp(b, dn[2], kd);
  }
  // talus slopes: scree from the layer above, darker
  const talus = smooth(0.5, 0.75, ny) * (1 - smooth(0.9, 0.97, ny));
  r = lerp(r, up[0] * 0.8, talus * 0.5); g = lerp(g, up[1] * 0.8, talus * 0.5); b = lerp(b, up[2] * 0.8, talus * 0.5);
  // flats & benches: soil with sparse scrub
  const flat = smooth(0.9, 0.975, ny) * smooth(3, 10, h);
  const veg = smooth(0.15, 0.6, N2(x * 0.02, z * 0.02) * 0.6 + N3(x * 0.09, z * 0.09) * 0.4) * 0.75;
  const sr = lerp(lerp(SOIL[0], r, 0.35), SCRUB[0], veg), sg = lerp(lerp(SOIL[1], g, 0.35), SCRUB[1], veg), sb = lerp(lerp(SOIL[2], b, 0.35), SCRUB[2], veg);
  r = lerp(r, sr, flat); g = lerp(g, sg, flat); b = lerp(b, sb, flat);
  // waterline
  const wet = smooth(3.5, 0.3, h);
  r = lerp(r, WET[0], wet); g = lerp(g, WET[1], wet); b = lerp(b, WET[2], wet);
  if (salt > 0.01) {
    const v = smooth(0.2, 0.8, N2(x * 0.006, z * 0.006) * 0.5 + 0.5);
    const sr = lerp(SALT[0], SALT2[0], v), sg = lerp(SALT[1], SALT2[1], v), sb = lerp(SALT[2], SALT2[2], v);
    const k = smooth(0.1, 0.6, salt) * smooth(6, 2.5, h);
    r = lerp(r, sr, k); g = lerp(g, sg, k); b = lerp(b, sb, k);
  }
  out[0] = r; out[1] = g; out[2] = b;
}

// Edge vertex indices for skirts (shared by worker and main thread).
export function edgeLists(seg) {
  const g = seg + 1;
  const top = [], bottom = [], left = [], right = [];
  for (let i = 0; i <= seg; i++) {
    top.push(i);
    bottom.push(seg * g + i);
    left.push(i * g);
    right.push(i * g + seg);
  }
  return [top, bottom, left, right];
}
