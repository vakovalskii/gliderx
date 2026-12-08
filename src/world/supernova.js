// Sky event: a black hole devouring a supernova.
// A real (cheap) ray tracer on a far billboard: rays near the hole are integrated
// through Schwarzschild-like bending (a = -1.5 h^2 r / |r|^5, units of r_s), so the
// far side of the accretion disk is lensed over and under the shadow, the photon
// ring appears by itself and the supernova remnant behind is distorted.
// Far rays use the weak-field deflection 2/b instead of marching.
import * as THREE from 'three';

const vs = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

const fs = /* glsl */ `
uniform float uTime;
varying vec2 vUv;

float h2(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float s = 0.0, a = 0.5; mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 5; i++){ s += a * n2(p); p = m * p; a *= 0.5; } return s; }

const float INC = 0.17;        // disk tilt from edge-on
const float D = 17.0;          // camera distance (in r_s)
const float FOV = 0.8;
const float R_IN = 2.6, R_OUT = 12.5;
const vec3 CORE = vec3(19.0, 0.4, 9.0); // the supernova core being torn apart

mat3 rotX(float a){ float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }

// supernova remnant + stars, seen in camera-frame direction d
vec3 background(vec3 d, out float a){
  a = 0.0;
  if (d.z <= 0.05) return vec3(0.0);
  vec2 p = d.xy / d.z;
  float T = uTime;
  vec2 c = vec2(0.1, 0.04); // remnant sits right behind the hole -> lensed into arcs
  vec2 q = p - c;
  float rr = length(q);
  float ang = atan(q.y, q.x);
  float R = 0.42 + 0.015 * sin(T * 0.05);
  float fil = fbm(vec2(ang * 5.0, rr * 14.0 - T * 0.03)) ;
  float fil2 = pow(fbm(q * 9.0 + T * 0.01), 2.0);
  float shell = exp(-pow((rr - R) / (0.06 + 0.05 * fil), 2.0)) * (0.5 + 1.2 * fil2);
  float inner = smoothstep(R, 0.0, rr) * fbm(q * 5.0 + 3.0) * 0.45;
  vec3 ha = vec3(1.0, 0.22, 0.45), oiii = vec3(0.15, 0.75, 0.95), hot = vec3(1.0, 0.6, 0.25);
  vec3 col = mix(oiii, ha, smoothstep(R * 0.6, R * 1.1, rr + 0.1 * (fil - 0.5))) * shell * 1.3 + mix(hot, oiii, rr / R) * inner;
  // the stream torn from the remnant toward the hole (background part)
  float sd = abs(dot(normalize(vec2(-c.y, c.x)), p - c * smoothstep(0.0, 1.0, clamp(dot(p, c) / dot(c, c), 0.0, 1.0))));
  float lineT = clamp(dot(p, c) / dot(c, c), 0.0, 1.0);
  col += hot * exp(-pow(sd / (0.01 + 0.03 * lineT), 2.0)) * smoothstep(0.05, 0.3, lineT) * smoothstep(1.0, 0.6, lineT) * (0.5 + fbm(p * 20.0 - T * 0.2)) * 0.8;
  float st = step(0.997, h2(floor(p * 220.0)));
  col += vec3(0.85, 0.9, 1.0) * st * 0.9;
  a = clamp(dot(col, vec3(0.3, 0.5, 0.2)) * 0.8, 0.0, 1.0);
  return col;
}

// emission where the ray crosses the disk plane at point P, travelling along v
vec4 diskAt(vec3 P, vec3 v){
  float rc = length(P.xz);
  float T = uTime;
  vec4 o = vec4(0.0);
  float ang = atan(P.z, P.x);
  // accretion disk
  if (rc > R_IN && rc < R_OUT) {
    float kep = pow(rc, -1.5) * 6.0;
    float n = fbm(vec2((ang + T * kep * 0.15) * 4.0, rc * 2.2));
    float dens = smoothstep(R_IN, R_IN + 0.6, rc) * smoothstep(R_OUT, R_OUT * 0.55, rc) * (0.3 + 1.0 * n);
    float temp = pow(R_IN / rc, 0.75);
    vec3 vo = normalize(vec3(-P.z, 0.0, P.x)) * min(0.6, sqrt(0.5 / max(rc - 1.0, 0.5)));
    float g = 1.0 / (1.0 - dot(vo, -normalize(v)));
    g = clamp(g, 0.35, 2.4);
    vec3 c = mix(vec3(1.0, 0.3, 0.07), vec3(1.0, 0.86, 0.65), temp);
    c = mix(c, vec3(0.75, 0.85, 1.0), smoothstep(1.2, 2.2, g) * 0.6);
    float I = temp * temp * 4.0 * g * g * g;
    o.rgb = c * I * dens;
    o.a = clamp(dens * 0.85, 0.0, 1.0);
  }
  // inside the last stable orbit: gas plunges into the horizon, dimmed and reddened
  if (rc > 1.05 && rc < R_IN) {
    float s = ang - 3.5 * log(rc) - T * 1.6;
    float pl = smoothstep(1.05, 1.6, rc) * (0.35 + 0.8 * fbm(vec2(s * 2.5, rc * 6.0)));
    o.rgb += vec3(0.9, 0.22, 0.05) * pl * 0.9 * (rc - 1.0);
    o.a = max(o.a, pl * 0.5);
  }
  // tidal streams spiralling in from the torn supernova core; clumps crawl inward
  if (rc > 6.0 && rc < 26.0) {
    for (int k = 0; k < 2; k++) {
      float s = ang - 2.4 * log(rc) + 0.6 + float(k) * 3.14159 - T * 0.03;
      float w = atan(sin(s), cos(s));
      float arm = exp(-w * w / (0.02 + 0.004 * rc)) * smoothstep(26.0, 17.0, rc) * smoothstep(6.0, 10.0, rc);
      float clumps = fbm(vec2(s * 2.0, log(rc) * 9.0 + T * 0.9)); // phase grows with time -> clumps fall inward
      arm *= 0.25 + 1.3 * smoothstep(0.35, 0.75, clumps);
      o.rgb += mix(vec3(1.0, 0.55, 0.28), vec3(0.6, 0.8, 1.0), float(k)) * arm * 2.0;
      o.a = max(o.a, arm * 0.75);
    }
  }
  return o;
}

void main(){
  vec2 uv = vUv * 2.0 - 1.0;
  float edge = smoothstep(1.0, 0.75, length(uv));
  if (edge <= 0.0) discard;
  mat3 R = rotX(INC);
  vec3 ro = R * vec3(0.0, 0.0, -D);
  vec3 rd = R * normalize(vec3(uv * FOV, 1.0));

  vec3 col = vec3(0.0);
  float acc = 0.0;
  bool captured = false;
  vec3 dirOut;
  float coreGlow = 0.0;
  float b = length(cross(ro, rd));

  if (b > 7.5) {
    // weak field: straight ray, one disk crossing, deflected background
    float t = -ro.y / rd.y;
    if (t > 0.0) { vec4 e = diskAt(ro + rd * t, rd); col += e.rgb; acc = e.a; }
    vec3 cp = ro - dot(ro, rd) * rd;
    dirOut = normalize(rd - normalize(cp) * (2.0 / b));
    vec3 toC = CORE - ro;
    float dc = length(cross(toC, rd));
    coreGlow = exp(-dc * 0.9);
  } else {
    vec3 pos = ro, vel = rd;
    float h2c = dot(cross(pos, vel), cross(pos, vel));
    for (int i = 0; i < 80; i++) {
      float r = length(pos);
      if (r < 1.0) { captured = true; break; }
      if (r > 34.0 && dot(pos, vel) > 0.0) break;
      float dt = clamp(0.09 * r, 0.025, 1.0);
      vec3 accl = -1.5 * h2c * pos / pow(r, 5.0);
      vec3 nv = vel + accl * dt;
      vec3 np = pos + nv * dt;
      if (sign(np.y) != sign(pos.y) && acc < 0.98) {
        float f = pos.y / (pos.y - np.y);
        vec4 e = diskAt(mix(pos, np, f), nv);
        col += (1.0 - acc) * e.rgb;
        acc += (1.0 - acc) * e.a;
      }
      coreGlow = max(coreGlow, exp(-length(np - CORE) * 0.9));
      float rr = length(np.xz);
      if (rr > 1.5 && rr < 14.0) col += (1.0 - acc) * vec3(1.0, 0.55, 0.3) * exp(-abs(np.y) * 2.2) * pow(R_IN / max(rr, R_IN), 1.5) * dt * 0.09;
      pos = np; vel = nv;
    }
    dirOut = normalize(vel);
  }

  // the core flares now and then while it is being shredded
  float flare = 0.6 + 0.4 * sin(uTime * 0.7) + 2.5 * pow(max(0.0, sin(uTime * 0.11)), 40.0);
  col += (1.0 - acc) * vec3(0.7, 0.85, 1.0) * coreGlow * 2.2 * flare;

  float bgA = 0.0;
  if (!captured) {
    vec3 bg = background(transpose(R) * dirOut, bgA);
    col += (1.0 - acc) * bg;
  }
  float alpha = captured ? 1.0 : clamp(max(acc, bgA + coreGlow * 0.5), 0.0, 1.0);
  if (captured) col *= 1.0; // shadow stays black except disk light in front of it
  gl_FragColor = vec4(col * edge, alpha * edge);
}`;

export function makeSupernova(sunDir, timeUniform) {
  const mat = new THREE.ShaderMaterial({
    vertexShader: vs,
    fragmentShader: fs,
    uniforms: { uTime: timeUniform },
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1.5;
  mesh.scale.setScalar(30000);
  // opposite side of the sky from the sunset, fairly high
  const sunAz = Math.atan2(sunDir.x, sunDir.z);
  const dir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - 27), sunAz + THREE.MathUtils.degToRad(150));
  const tilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -0.3);
  return {
    mesh,
    follow(camera) {
      mesh.position.copy(camera.position).addScaledVector(dir, 25000);
      mesh.lookAt(camera.position);
      mesh.quaternion.multiply(tilt);
    },
  };
}
