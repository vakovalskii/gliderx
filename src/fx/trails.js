// Wingtip vapour trails: ribbon geometry fed from ship.wingTips each frame.
import * as THREE from 'three';

export class Trail {
  constructor(scene, n = 70) {
    this.n = n;
    this.pts = new Float32Array(n * 3);
    this.side = new Float32Array(n * 3);
    this.str = new Float32Array(n);
    this.pos = new Float32Array(n * 2 * 3);
    this.alpha = new Float32Array(n * 2);
    const idx = [];
    for (let i = 0; i < n - 1; i++) {
      const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
      idx.push(a, b, c, b, d, c);
    }
    const geo = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.aA = new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.aPos);
    geo.setAttribute('aA', this.aA);
    geo.setIndex(idx);
    const mat = new THREE.ShaderMaterial({
      vertexShader: `attribute float aA; varying float vA; void main(){ vA = aA; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `varying float vA; void main(){ gl_FragColor = vec4(vec3(1.15,1.1,1.05), vA * 0.3); }`,
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.init = false;
    scene.add(this.mesh);
  }

  push(p, side, strength) {
    const n = this.n;
    if (!this.init) {
      for (let i = 0; i < n; i++) { this.pts[i * 3] = p.x; this.pts[i * 3 + 1] = p.y; this.pts[i * 3 + 2] = p.z; }
      this.init = true;
    }
    this.pts.copyWithin(3, 0, (n - 1) * 3);
    this.side.copyWithin(3, 0, (n - 1) * 3);
    this.str.copyWithin(1, 0, n - 1);
    this.pts[0] = p.x; this.pts[1] = p.y; this.pts[2] = p.z;
    this.side[0] = side.x; this.side[1] = side.y; this.side[2] = side.z;
    this.str[0] = strength;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const w = 0.04 + t * 0.22;
      const k = i * 3, a = i * 6;
      for (let s = 0; s < 2; s++) {
        const sg = s === 0 ? -w : w;
        this.pos[a + s * 3] = this.pts[k] + this.side[k] * sg;
        this.pos[a + s * 3 + 1] = this.pts[k + 1] + this.side[k + 1] * sg;
        this.pos[a + s * 3 + 2] = this.pts[k + 2] + this.side[k + 2] * sg;
        this.alpha[i * 2 + s] = this.str[i] * (1 - t) * Math.min(1, t * 6);
      }
    }
    this.aPos.needsUpdate = true; this.aA.needsUpdate = true;
  }
}
