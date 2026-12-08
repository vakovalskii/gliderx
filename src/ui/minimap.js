// Heading-up minimap with hillshade, sea, flocks and the "best line":
// a path traced ahead along the lowest ground (canyon floors), kept centred
// between the walls.
import { height } from '../world/world.js';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

export function tracePath(px, pz, fx, fz, steps = 34, step = 55) {
  let th = Math.atan2(fz, fx);
  let x = px, z = pz;
  const pts = [[x, z]];
  const g = (x, z) => Math.max(height(x, z), 0);
  for (let i = 0; i < steps; i++) {
    let best = Infinity, bestTh = th;
    for (let da = -0.7; da <= 0.701; da += 0.1) {
      const a = th + da;
      const cx = Math.cos(a), cz = Math.sin(a);
      const nx = x + cx * step, nz = z + cz * step;
      const mid = g(x + cx * step * 0.5, z + cz * step * 0.5);
      const end = g(nx, nz);
      const far = g(x + cx * step * 2, z + cz * step * 2);
      const hl = g(nx - cz * 35, nz + cx * 35), hr = g(nx + cz * 35, nz - cx * 35);
      const open = hl < 4 && hr < 4 ? 45 : 0; // prefer canyons over open sea
      const cost = Math.max(mid, end) + far * 0.4 + Math.abs(hl - hr) * 0.12 + Math.abs(da) * 12 + open;
      if (cost < best) { best = cost; bestTh = a; }
    }
    th = bestTh;
    x += Math.cos(th) * step; z += Math.sin(th) * step;
    pts.push([x, z]);
  }
  return pts;
}

export class Minimap {
  constructor(canvas, span = 2600, res = 260) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.size = canvas.width;
    this.span = span;
    this.res = res;
    this.front = document.createElement('canvas');
    this.front.width = this.front.height = res;
    this.back = new ImageData(res, res);
    this.base = new Uint8ClampedArray(res * res * 4);
    this.H = new Float32Array(res * res);
    this.shadeAlt = -1e9;
    this.shown = new ImageData(res, res);
    this.rowH = new Float32Array(res);
    this.gen = null;
    this.center = null;
    this.path = [];
    this.pathT = 0;
  }

  startGen(x, z) {
    const cell = this.span / this.res;
    this.gen = { x: Math.round(x / cell) * cell, z: Math.round(z / cell) * cell, row: 0 };
  }

  stepGen(rows) {
    const G = this.gen, R = this.res, cell = this.span / R;
    const d = this.back.data;
    const x0 = G.x - this.span / 2, z0 = G.z - this.span / 2;
    for (let r = 0; r < rows && G.row < R; r++, G.row++) {
      const j = G.row;
      let prev = height(x0 - cell, z0 + j * cell);
      for (let i = 0; i < R; i++) {
        const h = height(x0 + i * cell, z0 + j * cell);
        this.H[j * R + i] = h;
        const up = j === 0 ? h : this.rowH[i];
        this.rowH[i] = h;
        const k = (j * R + i) * 4;
        if (h < 0) {
          const dep = clamp(-h / 25, 0, 1);
          d[k] = 40 - 25 * dep; d[k + 1] = 95 - 50 * dep; d[k + 2] = 110 - 40 * dep;
        } else {
          const shade = clamp(0.75 + ((prev - h) + (up - h)) * 0.035, 0.25, 1.35);
          const t = clamp(h / 220, 0, 1);
          d[k] = (90 + 130 * t) * shade; d[k + 1] = (55 + 105 * t) * shade; d[k + 2] = (38 + 80 * t) * shade;
        }
        d[k + 3] = 255;
        prev = h;
      }
    }
    if (G.row >= R) {
      this.base.set(this.back.data);
      this.center = { x: G.x, z: G.z };
      this.shadeAlt = -1e9;
      this.gen = null;
    }
  }

  update(dt, ship, flocks) {
    const p = ship.pos;
    if (!this.gen && (!this.center || Math.hypot(p.x - this.center.x, p.z - this.center.z) > this.span * 0.12)) this.startGen(p.x, p.z);
    if (this.gen) this.stepGen(this.center ? 14 : this.res);

    // obstacle overlay: everything higher than you (minus margin) turns red
    if (this.center && Math.abs(p.y - this.shadeAlt) > 6) {
      this.shadeAlt = p.y;
      const d = this.shown.data, b = this.base, H = this.H, lim = p.y - 8;
      for (let i = 0, n = H.length; i < n; i++) {
        const k = i * 4;
        if (H[i] > lim) {
          const over = Math.min(1, (H[i] - lim) / 60);
          d[k] = b[k] * 0.45 + 150 + 60 * over; d[k + 1] = b[k + 1] * 0.35 + 30; d[k + 2] = b[k + 2] * 0.35 + 25;
        } else { d[k] = b[k]; d[k + 1] = b[k + 1]; d[k + 2] = b[k + 2]; }
        d[k + 3] = 255;
      }
      this.front.getContext('2d').putImageData(this.shown, 0, 0);
    }
    this.pathT -= dt;
    if (this.pathT <= 0) {
      this.path = tracePath(p.x, p.z, ship.fwd.x, ship.fwd.z);
      this.pathT = 0.35;
    }

    const c = this.ctx, S = this.size, half = S / 2, sc = S / (this.span * 0.62);
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, S, S);
    c.save();
    c.beginPath(); c.arc(half, half, half - 2, 0, Math.PI * 2); c.clip();
    c.fillStyle = 'rgba(10,8,6,0.75)'; c.fillRect(0, 0, S, S);
    c.translate(half, half);
    c.rotate(ship.yaw);
    if (this.center) {
      const ox = (this.center.x - this.span / 2 - p.x) * sc;
      const oz = (this.center.z - this.span / 2 - p.z) * sc;
      c.globalAlpha = 0.92;
      c.imageSmoothingEnabled = true;
      c.drawImage(this.front, ox, oz, this.span * sc, this.span * sc);
      c.globalAlpha = 1;
    }
    // best line
    if (this.path.length > 1) {
      c.lineCap = 'round'; c.lineJoin = 'round';
      for (const [w, col] of [[10, 'rgba(255,176,112,0.22)'], [3.5, 'rgba(255,205,150,0.95)']]) {
        c.beginPath();
        this.path.forEach(([x, z], i) => { const mx = (x - p.x) * sc, mz = (z - p.z) * sc; i ? c.lineTo(mx, mz) : c.moveTo(mx, mz); });
        c.lineWidth = w; c.strokeStyle = col; c.stroke();
      }
    }
    // flocks
    c.fillStyle = 'rgba(255,255,255,0.85)';
    for (const fl of flocks) {
      for (let i = 0; i < fl.birds.length; i += 4) {
        const b = fl.birds[i].p;
        c.fillRect((b.x - p.x) * sc - 1.5, (b.z - p.z) * sc - 1.5, 3, 3);
      }
    }
    // north marker
    c.fillStyle = '#ffb070'; c.font = '20px ui-monospace, Menlo, monospace'; c.textAlign = 'center';
    c.fillText('С', 0, -half + 26);
    c.restore();
    // ship arrow
    c.fillStyle = '#f3e6d4';
    c.beginPath(); c.moveTo(half, half - 16); c.lineTo(half + 10, half + 12); c.lineTo(half, half + 6); c.lineTo(half - 10, half + 12); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(243,230,212,0.35)'; c.lineWidth = 2;
    c.beginPath(); c.arc(half, half, half - 2, 0, Math.PI * 2); c.stroke();
  }
}
