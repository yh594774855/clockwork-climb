// Sky dome, lights, fog, haze sea and a procedural environment map for the metals.
import * as THREE from 'three';
import { hazeTexture } from './textures.js';

export const PALETTES = {
  dawn: { top: 0x3b4a7a, mid: 0xe8a36a, bottom: 0xf6d29a, fog: 0xe0a877, sun: 0xffd9a0, sunDir: [0.5, 0.55, 0.35], hemiSky: 0xffe0b8, hemiGround: 0x5a3b28, haze: 0xffc488, exposure: 1.0 },
  noon: { top: 0x3f6ea8, mid: 0xb9c9cf, bottom: 0xead6a8, fog: 0xc9c2a6, sun: 0xfff1d6, sunDir: [0.3, 0.85, 0.2], hemiSky: 0xdfeaff, hemiGround: 0x6a4a2c, haze: 0xf1dcae, exposure: 0.95 },
  ember: { top: 0x2a1c2e, mid: 0xb2543a, bottom: 0xf09a52, fog: 0xb86a46, sun: 0xffb27a, sunDir: [-0.5, 0.45, 0.4], hemiSky: 0xffb890, hemiGround: 0x3a2018, haze: 0xff9a5a, exposure: 1.05 },
  dusk: { top: 0x1e2050, mid: 0x9a5a8a, bottom: 0xf0a070, fog: 0x8a5f7a, sun: 0xffc090, sunDir: [-0.6, 0.35, -0.3], hemiSky: 0xd0b0ff, hemiGround: 0x3a2430, haze: 0xd88a8a, exposure: 1.05 },
  teal: { top: 0x10303e, mid: 0x3f8f8a, bottom: 0xd8c08a, fog: 0x5e8a82, sun: 0xfff0c8, sunDir: [0.4, 0.6, -0.4], hemiSky: 0xb8fff0, hemiGround: 0x2e3a30, haze: 0x9fd8c0, exposure: 1.0 },
  echo: { top: 0x152b40, mid: 0x62858b, bottom: 0xe1a16d, fog: 0x647c7d, sun: 0xffd19a, sunDir: [-0.35, 0.55, 0.55], hemiSky: 0xb7e5dc, hemiGround: 0x473528, haze: 0xc99a70, exposure: 1.0 },
  resonance: { top: 0x171c3b, mid: 0x66557e, bottom: 0xdf946a, fog: 0x6c637a, sun: 0xffc27f, sunDir: [0.45, 0.48, -0.5], hemiSky: 0xc9c3ff, hemiGround: 0x392b38, haze: 0xc28b89, exposure: 1.05 },
  night: { top: 0x070a1e, mid: 0x2a2a5e, bottom: 0x9a6a5a, fog: 0x2e2a4a, sun: 0xb8c8ff, sunDir: [0.3, 0.6, 0.5], hemiSky: 0x8a9aff, hemiGround: 0x2a1a20, haze: 0x6a5a9a, exposure: 1.15 },
};

const SKY_VS = `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;
const SKY_FS = `
uniform vec3 uTop; uniform vec3 uMid; uniform vec3 uBottom; uniform vec3 uSunDir; uniform vec3 uSun; uniform float uTime; uniform float uStars;
varying vec3 vDir;
float hash(vec3 p){ p = fract(p*0.3183099+.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
void main(){
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 col = h > 0.0 ? mix(uMid, uTop, pow(clamp(h,0.0,1.0), 0.55)) : mix(uMid, uBottom, pow(clamp(-h*2.5,0.0,1.0), 0.6));
  float s = max(dot(d, normalize(uSunDir)), 0.0);
  col += uSun * (pow(s, 600.0) * 2.5 + pow(s, 12.0) * 0.35 + pow(s, 3.0) * 0.12);
  // faint high streaks of cloud
  float band = sin(d.x*6.0 + uTime*0.02) * sin(d.z*5.0 - uTime*0.015);
  col += vec3(0.06,0.04,0.02) * smoothstep(0.2, 0.9, band) * smoothstep(0.05, 0.35, h) * (1.0 - uStars);
  if (uStars > 0.0) {
    vec3 q = floor(d * 220.0);
    float st = step(0.996, hash(q)) * smoothstep(0.05, 0.4, h);
    col += vec3(st) * uStars * (0.6 + 0.4*sin(uTime*2.0 + hash(q)*30.0));
  }
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Stage {
  constructor(renderer, scene) {
    this.renderer = renderer;
    this.scene = scene;
    this.skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VS, fragmentShader: SKY_FS, side: THREE.BackSide, depthWrite: false, depthTest: true,
      uniforms: { uTop: { value: new THREE.Color() }, uMid: { value: new THREE.Color() }, uBottom: { value: new THREE.Color() }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSun: { value: new THREE.Color() }, uTime: { value: 0 }, uStars: { value: 0 } },
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(600, 32, 16), this.skyMat);
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -10;
    scene.add(this.sky);

    this.hemi = new THREE.HemisphereLight(0xffffff, 0x333333, 0.9);
    scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffffff, 2.4);
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.03;
    const sc = this.sun.shadow.camera; sc.left = -22; sc.right = 22; sc.top = 22; sc.bottom = -22; sc.near = 1; sc.far = 90;
    scene.add(this.sun); scene.add(this.sun.target);
    this.fill = new THREE.DirectionalLight(0xffffff, 0.35);
    scene.add(this.fill);

    scene.fog = new THREE.Fog(0xffffff, 60, 260);

    // haze sea far below
    const hz = hazeTexture();
    hz.repeat.set(10, 10);
    this.hazeTex = hz;
    this.hazeMat = new THREE.MeshBasicMaterial({ map: hz, transparent: true, opacity: 0.55, depthWrite: false, color: 0xffffff, fog: true });
    this.haze = new THREE.Mesh(new THREE.PlaneGeometry(700, 700), this.hazeMat);
    this.haze.rotation.x = -Math.PI / 2;
    scene.add(this.haze);
    this.haze2 = new THREE.Mesh(new THREE.PlaneGeometry(700, 700), this.hazeMat.clone());
    this.haze2.rotation.x = -Math.PI / 2;
    this.haze2.material.map = hz.clone(); this.haze2.material.map.repeat.set(6, 6); this.haze2.material.opacity = 0.5;
    scene.add(this.haze2);
    this.envRT = null;
  }

  apply(paletteName, minY) {
    const P = PALETTES[paletteName] || PALETTES.dawn;
    this.palette = P;
    const u = this.skyMat.uniforms;
    u.uTop.value.setHex(P.top); u.uMid.value.setHex(P.mid); u.uBottom.value.setHex(P.bottom);
    u.uSun.value.setHex(P.sun); u.uSunDir.value.set(...P.sunDir).normalize();
    u.uStars.value = paletteName === 'night' ? 1 : paletteName === 'dusk' || paletteName === 'resonance' ? 0.35 : 0;
    this.scene.fog.color.setHex(P.fog);
    this.hemi.color.setHex(P.hemiSky); this.hemi.groundColor.setHex(P.hemiGround);
    this.sun.color.setHex(P.sun);
    this.fill.color.setHex(P.hemiSky);
    this.sunDir = new THREE.Vector3(...P.sunDir).normalize();
    this.hazeMat.color.setHex(P.haze); this.haze2.material.color.setHex(P.haze);
    this.haze.position.y = minY - 6; this.haze2.position.y = minY - 2.5;
    this.renderer.toneMappingExposure = P.exposure;
    this.buildEnv(P);
  }

  // Small procedural environment: gradient dome + warm lamp panels, prefiltered for PBR reflections.
  buildEnv(P) {
    const pm = new THREE.PMREMGenerator(this.renderer);
    const envScene = new THREE.Scene();
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      uniforms: { uTop: { value: new THREE.Color(P.top) }, uMid: { value: new THREE.Color(P.mid) }, uBottom: { value: new THREE.Color(P.hemiGround) } },
      vertexShader: 'varying vec3 vD; void main(){ vD=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);} ',
      fragmentShader: 'uniform vec3 uTop; uniform vec3 uMid; uniform vec3 uBottom; varying vec3 vD; void main(){ float h=vD.y; vec3 c = h>0.0 ? mix(uMid,uTop,sqrt(h)) : mix(uMid,uBottom,sqrt(-h)); gl_FragColor=vec4(c*1.1,1.0);} ',
    });
    envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 24, 12), mat));
    const lamp = (color, intensity, pos, size) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(size[0], size[1]), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide }));
      m.position.set(...pos); m.lookAt(0, 0, 0); envScene.add(m);
    };
    const sd = new THREE.Vector3(...P.sunDir).normalize().multiplyScalar(8);
    lamp(P.sun, 9, [sd.x, sd.y, sd.z], [3, 3]);
    lamp(0xffc070, 3, [-6, 2, 5], [4, 1.2]);
    lamp(0xffd8a0, 2.2, [5, 4, -6], [5, 1]);
    lamp(0xffffff, 1.4, [0, 9, 0], [6, 6]);
    if (this.envRT) this.envRT.dispose();
    this.envRT = pm.fromScene(envScene, 0.035);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.9;
    pm.dispose();
    envScene.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
  }

  update(now, focus, camPos) {
    this.skyMat.uniforms.uTime.value = now;
    this.sky.position.copy(camPos);
    this.hazeTex.offset.set(now * 0.004, now * 0.002);
    this.haze2.material.map.offset.set(-now * 0.006, now * 0.003);
    this.haze.position.x = Math.round(focus.x / 70) * 70; this.haze.position.z = Math.round(focus.z / 70) * 70;
    this.haze2.position.x = this.haze.position.x; this.haze2.position.z = this.haze.position.z;
    // shadow-casting sun follows the player
    const d = this.sunDir;
    this.sun.position.set(focus.x + d.x * 40, focus.y + d.y * 40, focus.z + d.z * 40);
    this.sun.target.position.copy(focus);
    this.fill.position.set(focus.x - d.x * 30, focus.y + 10, focus.z - d.z * 30);
    this.fill.target = this.sun.target;
  }
}
