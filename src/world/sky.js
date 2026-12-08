// Sun, sky dome, our own soft sun disc, the static sky cube (fog colour,
// water reflections, image-based light) and the shadow-casting sun light.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { QUALITY } from '../core/config.js';

export const sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - 11), THREE.MathUtils.degToRad(205));
export const sunCol = new THREE.Color(1.0, 0.72, 0.46);

function configureSky(sky) {
  const u = sky.material.uniforms;
  u.turbidity.value = 4.2;
  u.rayleigh.value = 2.4;
  u.mieCoefficient.value = 0.0035;
  u.mieDirectionalG.value = 0.74;
  u.sunPosition.value.copy(sunDir);
  if (u.cloudCoverage) u.cloudCoverage.value = 0.0; // clouds are our own layer (clouds.js)
  if (u.showSunDisc) u.showSunDisc.value = 0; // the built-in disc is blinding
}

export function createSky(renderer, scene) {
  const sky = new Sky();
  sky.scale.setScalar(30000);
  configureSky(sky);
  scene.add(sky);

  // soft sun disc + halo with sane brightness
  const sunSprite = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.ShaderMaterial({
      uniforms: { uCol: { value: new THREE.Color(1.0, 0.78, 0.55) } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform vec3 uCol; varying vec2 vUv;
        void main(){
          float d = length(vUv - 0.5) * 2.0;
          float disc = smoothstep(0.075, 0.06, d);
          float halo = exp(-d * 7.0) * 0.55 + exp(-d * 2.2) * 0.12;
          gl_FragColor = vec4(uCol * (disc * 2.6 + halo), 1.0);
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    })
  );
  sunSprite.scale.setScalar(5200);
  sunSprite.frustumCulled = false;
  sunSprite.renderOrder = -2;
  scene.add(sunSprite);

  // static sky cube
  const skyScene = new THREE.Scene();
  const sky2 = new Sky();
  sky2.scale.setScalar(1000);
  configureSky(sky2);
  skyScene.add(sky2);
  const cubeRT = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  new THREE.CubeCamera(1, 5000, cubeRT).update(renderer, skyScene);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromCubemap(cubeRT.texture).texture;
  scene.environmentIntensity = 0.7;

  const sun = new THREE.DirectionalLight(sunCol, 3.1);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(QUALITY === 'high' ? 4096 : 2048);
  const sc = sun.shadow.camera;
  sc.left = -260; sc.right = 260; sc.top = 260; sc.bottom = -260; sc.near = 10; sc.far = 2500;
  sun.shadow.bias = -0.0008;
  sun.shadow.normalBias = 1.8;
  scene.add(sun, sun.target);

  return {
    sky, sun, sunSprite, skyCube: cubeRT.texture,
    // keep dome/sun around the camera and the shadow box around the ship
    update(camera, focus, t) {
      sunSprite.visible = sky.visible;
      sky.position.copy(camera.position);
      if (sky.material.uniforms.time) sky.material.uniforms.time.value = t;
      sunSprite.position.copy(camera.position).addScaledVector(sunDir, 20000);
      sunSprite.quaternion.copy(camera.quaternion);
      sun.target.position.copy(focus);
      sun.position.copy(focus).addScaledVector(sunDir, 1200);
    },
  };
}
