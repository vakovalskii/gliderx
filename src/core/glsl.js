// Shared GLSL snippets.
export const NOISE_GLSL = /* glsl */ `
float hash3(vec3 p){ p = fract(p*0.3183099 + 0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float vnoise(vec3 x){
  vec3 i = floor(x); vec3 f = fract(x); f = f*f*(3.0-2.0*f);
  return mix(mix(mix(hash3(i+vec3(0,0,0)), hash3(i+vec3(1,0,0)), f.x),
                 mix(hash3(i+vec3(0,1,0)), hash3(i+vec3(1,1,0)), f.x), f.y),
             mix(mix(hash3(i+vec3(0,0,1)), hash3(i+vec3(1,0,1)), f.x),
                 mix(hash3(i+vec3(0,1,1)), hash3(i+vec3(1,1,1)), f.x), f.y), f.z);
}
`;

// Fog that takes its colour from the sky itself (cube render of the sky),
// so distant cliffs melt exactly into the horizon. Plus low haze in canyons.
export const FOG_PARS = /* glsl */ `
uniform samplerCube uSky;
uniform float uFogDensity;
uniform float uUnder;
vec3 underColor(float y){ return mix(vec3(0.003, 0.025, 0.035), vec3(0.03, 0.17, 0.19), clamp(1.0 + y / 45.0, 0.0, 1.0)); }
vec3 applyFog(vec3 col, vec3 wpos){
  vec3 fv = wpos - cameraPosition;
  float fd = length(fv);
  vec3 dir = fv / max(fd, 1e-3);
  if (uUnder > 0.5) {
    // in-scattering: the water glows toward the (refracted) sun
    float toSun = pow(max(dot(dir, normalize(vec3(-0.25, 1.0, -0.45))), 0.0), 3.0);
    vec3 wc = underColor(cameraPosition.y) * (1.0 + 1.8 * toSun);
    return mix(col, wc, 1.0 - exp(-fd * 0.021));
  }
  float ff = 1.0 - exp(-pow(uFogDensity * fd, 2.0));
  float hz = (1.0 - exp(-fd * 0.0005)) * exp(-max(wpos.y, 0.0) * 0.02) * 0.22;
  ff = clamp(max(ff, hz), 0.0, 1.0);
  vec3 fc = min(textureLod(uSky, vec3(dir.x, max(dir.y, 0.04), dir.z), 3.0).rgb, vec3(1.4));
  return mix(col, fc, ff);
}
`;
