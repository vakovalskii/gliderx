// Worker: builds one terrain chunk (heights, colours, normals) off the main thread.
import { height, info, colorAt, edgeLists } from './world.js';

self.onmessage = (e) => {
  const { id, cx, cz, seg, size } = e.data;
  const step = size / seg;
  const n = seg + 3;
  const ox = cx * size, oz = cz * size;
  const H = new Float32Array(n * n);
  const T = new Float32Array(n * n);
  const S = new Float32Array(n * n);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      H[j * n + i] = height(ox + (i - 1) * step, oz + (j - 1) * step);
      T[j * n + i] = info.t;
      S[j * n + i] = info.salt;
    }
  }
  const g = seg + 1;
  const main = g * g;
  const total = main + 4 * g;
  const pos = new Float32Array(total * 3);
  const nor = new Float32Array(total * 3);
  const col = new Float32Array(total * 3);
  const c = [0, 0, 0];
  for (let j = 0; j < g; j++) {
    for (let i = 0; i < g; i++) {
      const k = (j + 1) * n + (i + 1);
      const h = H[k];
      let nx = H[k - 1] - H[k + 1];
      let ny = 2 * step;
      let nz = H[k - n] - H[k + n];
      const l = Math.hypot(nx, ny, nz);
      nx /= l; ny /= l; nz /= l;
      const v = (j * g + i) * 3;
      pos[v] = i * step; pos[v + 1] = h; pos[v + 2] = j * step;
      nor[v] = nx; nor[v + 1] = ny; nor[v + 2] = nz;
      colorAt(ox + i * step, oz + j * step, h, ny, T[k], c, S[k]);
      // cheap ambient occlusion: how far below its surroundings is this point
      const R = Math.max(1, Math.round(10 / step));
      const ii = i + 1, jj = j + 1;
      const s1 = H[jj * n + Math.max(0, ii - R)], s2 = H[jj * n + Math.min(n - 1, ii + R)];
      const s3 = H[Math.max(0, jj - R) * n + ii], s4 = H[Math.min(n - 1, jj + R) * n + ii];
      const cav = Math.max(0, (s1 + s2 + s3 + s4) * 0.25 - h);
      const ao = Math.max(0.45, 1 - cav / 22);
      col[v] = c[0] * ao; col[v + 1] = c[1] * ao; col[v + 2] = c[2] * ao;
    }
  }
  // skirts hide cracks between LOD levels
  const drop = 15 + step * 3;
  let s = main;
  for (const edge of edgeLists(seg)) {
    for (const vi of edge) {
      const a = vi * 3, b = s * 3;
      pos[b] = pos[a]; pos[b + 1] = pos[a + 1] - drop; pos[b + 2] = pos[a + 2];
      nor[b] = nor[a]; nor[b + 1] = nor[a + 1]; nor[b + 2] = nor[a + 2];
      col[b] = col[a]; col[b + 1] = col[a + 1]; col[b + 2] = col[a + 2];
      s++;
    }
  }
  self.postMessage({ id, cx, cz, seg, pos, nor, col }, [pos.buffer, nor.buffer, col.buffer]);
};
