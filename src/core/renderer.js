// WebGL renderer + post chain: sanitize (NaN guard) -> bloom -> output (ACES) -> grade.
// Also owns dynamic resolution.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { QUALITY, MAX_DPR, FPS_CAP } from './config.js';

const quadVS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;

export function createRenderer() {
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(MAX_DPR);
  renderer.setSize(innerWidth, innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.46;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  document.body.appendChild(renderer.domElement);
  return renderer;
}

export function createPost(renderer, scene, camera, time) {
  let dpr = MAX_DPR;
  const rt = new THREE.WebGLRenderTarget(innerWidth * dpr, innerHeight * dpr, { type: THREE.HalfFloatType, samples: 2 });
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));

  // kill NaN/Inf before bloom spreads them over the whole frame
  const sanitize = new ShaderPass({
    uniforms: { tDiffuse: { value: null } },
    vertexShader: quadVS,
    fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv;
      void main(){ vec4 c = texture2D(tDiffuse, vUv);
        if (any(isnan(c.rgb)) || any(isinf(c.rgb))) c.rgb = vec3(0.0);
        gl_FragColor = vec4(min(c.rgb, vec3(60.0)), 1.0); }`,
  });
  composer.addPass(sanitize);
  const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.3, 0.55, 2.2);
  composer.addPass(bloom);
  // bloom is soft by nature: run its whole mip chain at half the composer size (1/4 of the pixels)
  const bloomSetSize = bloom.setSize.bind(bloom);
  bloom.setSize = (w, h) => bloomSetSize(Math.max(1, Math.round(w / 3)), Math.max(1, Math.round(h / 3)));
  bloom.setSize(innerWidth * dpr, innerHeight * dpr); // addPass already sized it at full res
  composer.addPass(new OutputPass());

  // chromatic aberration (grows with flow), vignette, film grain
  const grade = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uTime: time, uFlow: { value: 0 }, uWet: { value: 0 }, uSpeed: { value: 0 }, uUnder: { value: 0 }, uSunUV: { value: new THREE.Vector2(0.5, 1.2) }, uAspect: { value: innerWidth / innerHeight } },
    vertexShader: quadVS,
    fragmentShader: `
      uniform sampler2D tDiffuse; uniform float uTime; uniform float uFlow; uniform float uWet; uniform float uSpeed; uniform float uUnder; uniform vec2 uSunUV; uniform float uAspect; varying vec2 vUv;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
      // water drops on the lens: each cell may hold a drop sliding down; drops refract the frame
      vec2 drops(vec2 uv, float wet, out float m){
        m = 0.0;
        vec2 off = vec2(0.0);
        for (int L = 0; L < 2; L++){
          float sc = L == 0 ? 9.0 : 17.0;
          vec2 g = vec2(uv.x * uAspect, uv.y) * sc;
          g.y += uTime * (0.25 + 0.2 * float(L));
          vec2 id = floor(g), f = fract(g) - 0.5;
          float r = h(id + float(L) * 7.1);
          if (r > wet * 0.9) continue;
          vec2 ctr = vec2(h(id + 3.3) - 0.5, h(id + 5.7) - 0.5) * 0.5;
          vec2 d = f - ctr;
          d.y *= 1.0 + 0.6 * (0.5 - f.y);
          float rad = 0.16 + 0.14 * h(id + 9.1);
          float k = smoothstep(rad, rad * 0.55, length(d));
          off += d * k * 0.08;
          m = max(m, k);
        }
        return off;
      }
      void main(){
        float wm;
        vec2 wo = uWet > 0.01 ? drops(vUv, uWet, wm) : vec2(0.0);
        vec2 uv0 = vUv - wo;
        if (uUnder > 0.5) uv0 += vec2(sin(vUv.y * 38.0 + uTime * 2.1), cos(vUv.x * 29.0 + uTime * 1.7)) * 0.0022;
        vec2 c = vUv - 0.5;
        float ca = 0.0012 + uFlow * 0.0025;
        vec3 col;
        // radial speed blur: the frame smears toward the edges as you go faster
        float blur = uSpeed * smoothstep(0.12, 0.75, length(c * vec2(uAspect * 0.75, 1.0)));
        if (blur > 0.01) {
          col = vec3(0.0);
          for (int i = 0; i < 6; i++){
            vec2 uvb = uv0 - c * blur * (float(i) / 5.0) * 0.075;
            col.r += texture2D(tDiffuse, uvb + c * ca).r;
            col.g += texture2D(tDiffuse, uvb).g;
            col.b += texture2D(tDiffuse, uvb - c * ca).b;
          }
          col /= 6.0;
        } else {
          col.r = texture2D(tDiffuse, uv0 + c * ca).r;
          col.g = texture2D(tDiffuse, uv0).g;
          col.b = texture2D(tDiffuse, uv0 - c * ca).b;
        }
        if (uWet > 0.01) col = mix(col, col * 1.08 + 0.03, wm * uWet);
        if (uUnder > 0.5) {
          // god rays fanning out from where the sun is (even off-screen above)
          vec2 d = vUv - uSunUV; d.x *= uAspect;
          float ang = atan(d.x, d.y);
          float rays = pow(max(0.0, sin(ang * 22.0 + sin(ang * 5.0 + uTime * 0.3) * 2.0)), 5.0) * 0.6
                     + pow(max(0.0, sin(ang * 53.0 - uTime * 0.4)), 9.0) * 0.4;
          rays *= exp(-length(d) * 1.1);
          col += vec3(0.3, 0.62, 0.56) * rays * 0.55;
          col = mix(col, col * vec3(0.55, 0.95, 1.0), 0.35);
        }
        float v = smoothstep(0.95, 0.25, length(c * vec2(1.0, 0.8)));
        col *= mix(0.62, 1.0, v);
        col += (h(vUv * 1000.0 + fract(uTime)) - 0.5) * 0.025;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  composer.addPass(grade);

  addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight;
    grade.uniforms.uAspect.value = camera.aspect;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
    composer.setSize(innerWidth, innerHeight);
  });

  // dynamic resolution: keep ~60+ fps by trading pixels
  function adapt(fps) {
    if (QUALITY !== 'auto') return;
    let nd = dpr;
    // keep it fluid on 120 Hz screens: back off below ~80 fps, climb only with clear headroom
    // targets follow the frame cap (60 by default): drop pixels when we can't hold it, climb back slowly
    const goal = FPS_CAP > 0 ? FPS_CAP : 120;
    if (fps < goal * 0.88 && dpr > 0.6) nd = Math.max(0.6, dpr - (fps < goal * 0.7 ? 0.2 : 0.1));
    else if (fps > goal * 0.97 && dpr < MAX_DPR) nd = Math.min(MAX_DPR, dpr + 0.05);
    if (nd !== dpr) {
      dpr = nd;
      renderer.setPixelRatio(dpr);
      composer.setPixelRatio(dpr);
      composer.setSize(innerWidth, innerHeight);
    }
  }

  return { composer, bloom, grade, sanitize, adapt, get dpr() { return dpr; } };
}
