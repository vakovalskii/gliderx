// Terrain streaming: LOD chunks built in a worker pool from world.js, with the rock/sand shader.
import * as THREE from 'three';
import { CHUNK, edgeLists } from './world.js';
import { NOISE_GLSL, FOG_PARS } from '../core/glsl.js';
import { under } from '../core/shared.js';

const RADIUS = 6;
const MAX_IN_FLIGHT = 10;

function segFor(dc) {
  if (dc <= 1) return 256; // 1.6 m cells near the ship: crisp ledges, no saw-teeth on rims
  if (dc <= 2) return 128;
  if (dc <= 3) return 64;
  return 32;
}

const indexCache = new Map();
function indicesFor(seg) {
  if (indexCache.has(seg)) return indexCache.get(seg);
  const g = seg + 1;
  const idx = [];
  for (let j = 0; j < seg; j++) {
    for (let i = 0; i < seg; i++) {
      const a = j * g + i, b = a + 1, c = a + g, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  let s = g * g;
  for (const edge of edgeLists(seg)) {
    for (let k = 0; k < seg; k++) {
      const a = edge[k], b = edge[k + 1], a2 = s + k, b2 = s + k + 1;
      idx.push(a, a2, b, b, a2, b2, a, b, a2, b, b2, a2);
    }
    s += g;
  }
  const attr = new THREE.BufferAttribute(new Uint32Array(idx), 1);
  indexCache.set(seg, attr);
  return attr;
}

export function makeTerrainMaterial(skyCube, time) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93, metalness: 0 });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uSky = { value: skyCube };
    sh.uniforms.uFogDensity = { value: 0.00055 };
    sh.uniforms.uTime = time;
    sh.uniforms.uUnder = under;
    sh.vertexShader = 'varying vec3 vWPos;\nvarying vec3 vWN;\n' + sh.vertexShader.replace(
      '#include <worldpos_vertex>',
      '#include <worldpos_vertex>\n vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\n vWN = normalize(mat3(modelMatrix) * objectNormal);'
    );
    sh.fragmentShader =
      'varying vec3 vWPos;\nvarying vec3 vWN;\nuniform float uTime;\n' + NOISE_GLSL + FOG_PARS +
      'float caust(vec2 p, float t){ vec2 i = p; float c = 1.0; for (int n = 0; n < 3; n++){ float tt = t * (1.0 - 3.5 / float(n + 1)); i = p + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x)); c += 1.0 / length(vec2(p.x / (sin(i.x + tt) / 0.005), p.y / (cos(i.y + tt) / 0.005))); } c /= 3.0; c = 1.17 - pow(c, 1.4); return pow(abs(c), 8.0); }\n' +
      'float rockN(vec3 p){ return vnoise(p*0.16)*0.55 + vnoise(p*vec3(0.35,1.6,0.35))*0.35 + vnoise(p*0.9)*0.12; }\nfloat ledge(vec3 p){ float sy = p.y + vnoise(vec3(p.xz*0.012,3.0))*14.0; return smoothstep(0.25, 0.75, fract(sy*0.14 + vnoise(p*0.05)*0.4)); }\n' +
      sh.fragmentShader
        .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
          float dn = vnoise(vWPos*0.08)*0.55 + vnoise(vWPos*vec3(0.25,0.9,0.25))*0.35 + vnoise(vWPos*1.2)*0.1;
          diffuseColor.rgb *= 0.78 + 0.44*dn;
          vec3 fN = normalize(vWN);
          float steep = 1.0 - smoothstep(0.35, 0.7, abs(fN.y));
          float varnish = vnoise(vec3(vWPos.x*0.35, vWPos.y*0.025, vWPos.z*0.35)) * vnoise(vec3(vWPos.x*0.9, vWPos.y*0.05, vWPos.z*0.9));
          diffuseColor.rgb *= 1.0 - steep * smoothstep(0.15, 0.55, varnish) * 0.55;
          {
            // sedimentary strata: warped horizontal bands of different rock, strongest on walls
            float sy = vWPos.y + vnoise(vec3(vWPos.xz * 0.012, 3.0)) * 14.0 + vnoise(vWPos * 0.06) * 2.5;
            float bandFar = smoothstep(60.0, 400.0, length(vWPos - cameraPosition));
            float band = vnoise(vec3(sy * 0.16, 0.0, 0.0)) * 0.7 + (vnoise(vec3(sy * 0.55, 5.0, 0.0)) - 0.5) * 0.3 * (1.0 - bandFar) + 0.15 * bandFar;
            vec3 tint = mix(vec3(1.12, 0.92, 0.78), vec3(0.82, 0.86, 0.95), smoothstep(0.3, 0.7, band));
            tint = mix(tint, vec3(1.18, 1.08, 0.92), smoothstep(0.72, 0.8, band));
            float wallK = steep * smoothstep(0.5, 3.0, vWPos.y);
            diffuseColor.rgb *= mix(vec3(1.0), tint, wallK * 0.8);
            // water/varnish streaks running down the faces
            vec2 sxz = vWPos.xz * 0.18;
            float streak = vnoise(vec3(sxz, vWPos.y * 0.012)) * vnoise(vec3(sxz * 2.3, vWPos.y * 0.02 + 9.0));
            diffuseColor.rgb *= 1.0 - wallK * smoothstep(0.2, 0.55, streak) * 0.25;
            // flat tops: gravel speckle + dark scrub patches
            float flatK = smoothstep(0.85, 0.97, fN.y) * smoothstep(4.0, 8.0, vWPos.y);
            float camDg = length(vWPos - cameraPosition);
            float grav = vnoise(vWPos * 1.7) * 0.6 + vnoise(vWPos * 4.3) * 0.4;
            diffuseColor.rgb *= 1.0 + flatK * (grav - 0.5) * 0.18 * (1.0 - smoothstep(30.0, 160.0, camDg));
            float scrub = smoothstep(0.62, 0.7, vnoise(vWPos * 0.35) * 0.6 + vnoise(vWPos * 0.04) * 0.4);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.22, 0.2, 0.13), flatK * scrub * 0.7);
          }
          {
            // salt crust: voronoi cell edges on bright, flat ground just above the water
            float bright = smoothstep(0.55, 0.75, dot(vColor.rgb, vec3(0.33)));
            float flatG = smoothstep(0.95, 0.99, fN.y) * smoothstep(0.4, 1.0, vWPos.y) * smoothstep(3.5, 2.2, vWPos.y);
            float sk = bright * flatG;
            if (sk > 0.01) {
              vec2 sp = vWPos.xz * 0.22;
              vec2 ip = floor(sp), fp = fract(sp);
              float d1 = 8.0, d2 = 8.0;
              for (int yy = -1; yy <= 1; yy++) for (int xx = -1; xx <= 1; xx++) {
                vec2 o = vec2(float(xx), float(yy));
                vec2 rnd = vec2(hash3(vec3(ip + o, 1.0)), hash3(vec3(ip + o, 7.0)));
                float dd = length(o + rnd - fp);
                if (dd < d1) { d2 = d1; d1 = dd; } else if (dd < d2) d2 = dd;
              }
              float crack = 1.0 - smoothstep(0.02, 0.09, d2 - d1);
              diffuseColor.rgb *= 1.0 - crack * 0.45 * sk;
              diffuseColor.rgb *= 1.0 + 0.06 * sk * (vnoise(vWPos * 0.9) - 0.5);
            }
          }
          if (vWPos.y < 0.3) {
            float dpt = max(-vWPos.y, 0.0);
            // sand settles on gentle underwater slopes, combed into ripples by the swell
            float sandM = smoothstep(0.8, 0.93, fN.y) * smoothstep(0.0, -2.0, vWPos.y);
            float rip = sin(dot(vWPos.xz, vec2(0.83, 0.55)) * 2.4 + vnoise(vec3(vWPos.xz * 0.15, 0.0)) * 5.0);
            vec3 sand = vec3(0.62, 0.55, 0.42) * (0.9 + 0.1 * rip) * (0.85 + 0.3 * vnoise(vWPos * 0.3));
            diffuseColor.rgb = mix(diffuseColor.rgb, sand, sandM * 0.85);
            // caustics with a little chromatic split, fading with depth
            vec2 cp = mod(vWPos.xz * 0.09, 6.2831) - 250.0;
            float ct = uTime * 0.5;
            vec3 cs = vec3(caust(cp + 0.012, ct), caust(cp, ct), caust(cp - 0.012, ct));
            diffuseColor.rgb *= 1.0 + cs * 2.6 * exp(-dpt * 0.045) * smoothstep(0.3, -1.5, vWPos.y);
          }
          float rk = rockN(vWPos);
          diffuseColor.rgb *= 0.85 + 0.3*rk;
          // spectral absorption under water: red goes first, then green
          float dep = max(-vWPos.y, 0.0);
          diffuseColor.rgb *= exp(-dep * vec3(0.12, 0.035, 0.022));
          float sh = vWPos.y - 0.1 - 0.3*sin(uTime*0.9 + vWPos.x*0.05 + vWPos.z*0.03);
          float foam = smoothstep(0.45, 0.0, abs(sh)) * smoothstep(0.4, 0.75, vnoise(vec3(vWPos.xz*0.35, uTime*0.4)));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.85), foam*0.75);
        `)
        .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
          {
            float camD = length(vWPos - cameraPosition);
            float fade = 1.0 - smoothstep(120.0, 700.0, camD);
            if (fade > 0.0) {
              // one height sample, slope from screen-space derivatives (Mikkelsen bump): ~10x cheaper
              float b = rockN(vWPos) + ledge(vWPos) * steep * 0.6;
              vec3 vp = -vViewPosition;
              vec3 dpx = dFdx(vp), dpy = dFdy(vp);
              float dbx = dFdx(b), dby = dFdy(b);
              vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx);
              float det = dot(dpx, r1);
              vec3 grad = sign(det) * (dbx * r1 + dby * r2);
              normal = normalize(abs(det) * normal - grad * 1.6 * fade);
            }
          }
        `)
        .replace('#include <fog_fragment>', 'gl_FragColor.rgb = applyFog(gl_FragColor.rgb, vWPos);');
  };
  return mat;
}

export class Terrain {
  constructor(scene, material) {
    this.scene = scene;
    this.material = material;
    this.chunks = new Map(); // key -> { mesh, seg }
    this.pending = new Map(); // key -> seg
    this.workers = [];
    this.nextWorker = 0;
    const n = Math.max(2, Math.min(4, (navigator.hardwareConcurrency || 4) - 2));
    for (let i = 0; i < n; i++) {
      const w = new Worker(new URL('./terrainWorker.js', import.meta.url), { type: 'module' });
      w.onmessage = (e) => this.onChunk(e.data);
      this.workers.push(w);
    }
    this.wanted = new Map();
  }

  key(cx, cz) { return cx + ',' + cz; }

  update(px, pz) {
    const pcx = Math.floor(px / CHUNK), pcz = Math.floor(pz / CHUNK);
    const want = [];
    this.wanted.clear();
    for (let dz = -RADIUS; dz <= RADIUS; dz++) {
      for (let dx = -RADIUS; dx <= RADIUS; dx++) {
        const cx = pcx + dx, cz = pcz + dz;
        const dc = Math.max(Math.abs(dx), Math.abs(dz));
        const seg = segFor(dc);
        const k = this.key(cx, cz);
        this.wanted.set(k, seg);
        const ch = this.chunks.get(k);
        if (ch) ch.mesh.castShadow = dc <= 2;
        if ((!ch || ch.seg !== seg) && this.pending.get(k) !== seg) {
          want.push({ cx, cz, seg, k, d: dx * dx + dz * dz + (ch ? 4 : 0) });
        }
      }
    }
    want.sort((a, b) => a.d - b.d);
    for (const w of want) {
      if (this.pending.size >= MAX_IN_FLIGHT) break;
      this.pending.set(w.k, w.seg);
      const worker = this.workers[this.nextWorker++ % this.workers.length];
      worker.postMessage({ id: w.k, cx: w.cx, cz: w.cz, seg: w.seg, size: CHUNK });
    }
    for (const [k, ch] of this.chunks) {
      if (!this.wanted.has(k)) {
        this.scene.remove(ch.mesh);
        ch.mesh.geometry.dispose();
        this.chunks.delete(k);
      }
    }
  }

  onChunk({ id, cx, cz, seg, pos, nor, col }) {
    if (this.pending.get(id) === seg) this.pending.delete(id);
    const wantSeg = this.wanted.get(id);
    if (wantSeg === undefined) return;
    const cur = this.chunks.get(id);
    if (cur && cur.seg === wantSeg && seg !== wantSeg) return; // stale LOD
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setIndex(indicesFor(seg));
    geo.computeBoundingSphere();
    const old = this.chunks.get(id);
    if (old) {
      old.mesh.geometry.dispose();
      old.mesh.geometry = geo;
      old.seg = seg;
    } else {
      const mesh = new THREE.Mesh(geo, this.material);
      mesh.position.set(cx * CHUNK, 0, cz * CHUNK);
      mesh.receiveShadow = true;
      mesh.castShadow = true;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      this.scene.add(mesh);
      this.chunks.set(id, { mesh, seg });
    }
  }

  progress() {
    let ready = 0;
    for (const [k, seg] of this.wanted) {
      const ch = this.chunks.get(k);
      if (ch && ch.seg === seg) ready++;
    }
    return this.wanted.size ? ready / this.wanted.size : 0;
  }
}
