// Cloud layer: one huge high plane with a procedural cloud shader.
import * as THREE from 'three';

// A lit cloud deck: big plane high above, fbm density with domain warp,
// self-shadowing toward the sun, golden rims, fades into the sky at the horizon.
const vs = /* glsl */ `
varying vec3 vW;
void main(){
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vW = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const fs = /* glsl */ `
uniform float uTime;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform samplerCube uSky;
varying vec3 vW;

float h2(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float n2(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y);
}
float fbm(vec2 p){
  float s = 0.0, a = 0.5;
  mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 6; i++){ s += a * n2(p); p = m * p; a *= 0.5; }
  return s;
}
float density(vec2 p){
  vec2 q = vec2(fbm(p + vec2(0.0, uTime * 0.004)), fbm(p + vec2(5.2, 1.3)));
  float d = fbm(p + 1.6 * q + vec2(uTime * 0.006, 0.0));
  // big-scale coverage so there are clear gaps of sky
  float cov = n2(p * 0.18 + 3.0) * 0.6 + n2(p * 0.07 - 7.0) * 0.4;
  return smoothstep(0.42, 0.78, d * (0.55 + 0.75 * cov));
}

void main(){
  vec3 toP = vW - cameraPosition;
  float dist = length(toP);
  vec3 V = toP / dist;
  vec2 p = vW.xz * 0.00042;
  float d = density(p);
  if (d < 0.01) discard;
  // light march toward the sun across the layer
  vec2 sd = normalize(uSunDir.xz) * 0.035;
  float occ = density(p + sd) * 0.5 + density(p + sd * 2.0) * 0.35 + density(p + sd * 3.5) * 0.15;
  float lit = clamp(1.0 - occ * 1.1, 0.0, 1.0);
  float toward = pow(max(dot(V, uSunDir), 0.0), 6.0);
  vec3 skyCol = textureLod(uSky, vec3(V.x, max(V.y, 0.03), V.z), 4.0).rgb;
  vec3 shadowCol = mix(vec3(0.16, 0.14, 0.2), skyCol * 0.55, 0.5);
  vec3 litCol = uSunCol * (1.15 + 2.2 * toward);
  vec3 col = mix(shadowCol, litCol, pow(lit, 1.4));
  // thin edges catch the light (silver/gold lining)
  col += uSunCol * (1.0 - d) * (0.6 + 3.0 * toward) * lit;
  float horizon = smoothstep(0.0, 0.22, V.y);
  float far = 1.0 - smoothstep(14000.0, 30000.0, dist);
  float a = d * horizon * far;
  col = mix(skyCol, col, smoothstep(0.0, 0.5, horizon) * (0.4 + 0.6 * far));
  gl_FragColor = vec4(col, a * 0.95);
}`;

export function makeClouds(skyCube, sunDir, sunCol, timeUniform) {
  const geo = new THREE.PlaneGeometry(70000, 70000, 1, 1);
  geo.rotateX(Math.PI / 2); // face down
  const mat = new THREE.ShaderMaterial({
    vertexShader: vs,
    fragmentShader: fs,
    uniforms: { uTime: timeUniform, uSunDir: { value: sunDir }, uSunCol: { value: sunCol }, uSky: { value: skyCube } },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;
  return {
    mesh,
    follow(x, z) { mesh.position.set(x, 2300, z); },
  };
}
