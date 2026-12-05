// Tiny wind-up automaton: brass body, clock-face belly, copper head with a glowing eye,
// top hat, and a wind-up key on its back that spins backwards while you rewind.
import * as THREE from 'three';
import { getMaterials } from './materials.js';
import { gearGeo } from './geometry.js';

export class Character {
  constructor(ghost = false, ghostStyle = null) {
    let M = getMaterials();
    if (ghost) {
      const style = ghostStyle || {};
      const gm = new THREE.MeshBasicMaterial({
        color: style.color ?? 0x9ff6ff,
        transparent: true,
        opacity: style.opacity ?? 0.28,
        depthWrite: false,
        blending: style.additive === false ? THREE.NormalBlending : THREE.AdditiveBlending,
      });
      if (style.scanlines) {
        gm.onBeforeCompile = (shader) => {
          shader.vertexShader = shader.vertexShader.replace(
            '#include <common>',
            '#include <common>\nvarying vec3 vEchoNormal; varying vec3 vEchoViewDirection;',
          ).replace(
            '#include <project_vertex>',
            '#include <project_vertex>\nvEchoNormal = normalize(normalMatrix * normal); vEchoViewDirection = normalize(-mvPosition.xyz);',
          );
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <common>',
            '#include <common>\nvarying vec3 vEchoNormal; varying vec3 vEchoViewDirection;',
          ).replace(
            '#include <opaque_fragment>',
            'float echoRim = pow(1.0 - abs(dot(normalize(vEchoNormal), normalize(vEchoViewDirection))), 2.0);\n' +
            'float echoScan = 0.97 + 0.03 * sin(gl_FragCoord.y * 0.8);\n' +
            'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.78, 0.46), echoRim * 0.22);\n' +
            'diffuseColor.a *= echoScan * (0.9 + 0.1 * echoRim);\n#include <opaque_fragment>',
          );
        };
        gm.customProgramCacheKey = () => 'clockwork-echo-scanline';
      }
      M = new Proxy(M, { get: (t, k) => (k === 'tex' ? t.tex : gm) });
      this.ghostMaterial = gm;
      this.ghostBaseOpacity = gm.opacity;
    }
    this.ghost = ghost;
    this.root = new THREE.Group();
    this.pivot = new THREE.Group(); // squash & stretch around the feet
    this.root.add(this.pivot);
    const P = this.pivot;
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.33, 0.32, 6, 16), M.brass);
    body.position.y = 0.72; P.add(body);
    this.body = body;
    const belt = new THREE.Mesh(new THREE.TorusGeometry(0.335, 0.035, 6, 24), M.copper);
    belt.rotation.x = Math.PI / 2; belt.position.y = 0.62; P.add(belt);
    // clock face belly
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.2, 24), M.clockFace);
    face.position.set(0, 0.78, 0.335); P.add(face);
    const handGeo = new THREE.BoxGeometry(0.018, 0.14, 0.01); handGeo.translate(0, 0.06, 0);
    this.hand1 = new THREE.Mesh(handGeo, M.dark); this.hand1.position.set(0, 0.78, 0.345); P.add(this.hand1);
    const handGeo2 = new THREE.BoxGeometry(0.022, 0.1, 0.01); handGeo2.translate(0, 0.045, 0);
    this.hand2 = new THREE.Mesh(handGeo2, M.dark); this.hand2.position.set(0, 0.78, 0.35); P.add(this.hand2);
    const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.205, 0.025, 6, 24), M.copper);
    bezel.position.set(0, 0.78, 0.33); P.add(bezel);
    // head
    const headG = new THREE.Group(); headG.position.y = 1.24; P.add(headG);
    this.head = headG;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.25, 20, 14), M.copper); headG.add(head);
    const visor = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 16), M.dark);
    visor.rotation.x = Math.PI / 2; visor.position.set(0, 0.02, 0.22); headG.add(visor);
    const eye = new THREE.Mesh(new THREE.CircleGeometry(0.075, 16), M.eye);
    eye.position.set(0, 0.02, 0.262); headG.add(eye);
    this.eye = eye;
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.03, 20), M.dark); brim.position.y = 0.2; headG.add(brim);
    const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.18, 0.26, 18), M.dark); hat.position.y = 0.33; headG.add(hat);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.182, 0.182, 0.05, 18), M.brass); band.position.y = 0.24; headG.add(band);
    const hatGear = new THREE.Mesh(gearGeo(0.06, 0.03, { teeth: 7, flat: false }), M.brass); hatGear.position.set(0.15, 0.25, 0.08); hatGear.rotation.y = 1.1; headG.add(hatGear);
    // antenna/ears as little gears
    for (const s of [-1, 1]) {
      const ear = new THREE.Mesh(gearGeo(0.08, 0.04, { teeth: 7, flat: false }), M.brass);
      ear.rotation.y = Math.PI / 2; ear.position.set(0.25 * s, 0.0, 0); headG.add(ear);
    }
    // wind-up key
    const key = new THREE.Group(); key.position.set(0, 0.85, -0.33); P.add(key);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.2, 8), M.brass); shaft.rotation.x = Math.PI / 2; shaft.position.z = -0.08; key.add(shaft);
    const bow = new THREE.Group(); bow.position.z = -0.19; key.add(bow);
    for (const s of [-1, 1]) { const loop = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.025, 6, 14), M.brass); loop.position.x = 0.1 * s; bow.add(loop); }
    this.key = bow;
    // arms
    this.arms = [-1, 1].map((s) => {
      const a = new THREE.Group(); a.position.set(0.36 * s, 0.86, 0); P.add(a);
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.22, 4, 8), M.copper); arm.position.y = -0.15; a.add(arm);
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), M.brass); hand.position.y = -0.32; a.add(hand);
      return a;
    });
    // feet
    this.feet = [-1, 1].map((s) => {
      const f = new THREE.Group(); f.position.set(0.16 * s, 0.3, 0); P.add(f);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.24, 8), M.iron); leg.position.y = -0.12; f.add(leg);
      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.1, 0.26), M.dark); boot.position.set(0, -0.25, 0.04); f.add(boot);
      return f;
    });
    this.root.traverse((o) => { if (o.isMesh) { o.castShadow = !ghost; } });
    this.walk = 0;
    this.squash = 0; this.squashV = 0;
    this.keySpin = 0;
    this.clockT = 0;
  }

  update(p, dt, opts) {
    // opts: { rewinding, speed, grounded, landed, jumped, now }
    this.root.position.set(p.x, p.y, p.z);
    this.root.rotation.y = p.facing;
    const sp = Math.hypot(p.vx, p.vz);
    const run = p.grounded ? Math.min(1, sp / 7) : 0;
    this.walk += dt * (4 + sp * 1.6) * (opts.rewinding ? -1 : 1);
    const sw = Math.sin(this.walk * 1.6) * run;
    this.feet[0].rotation.x = sw * 0.9; this.feet[1].rotation.x = -sw * 0.9;
    this.feet[0].position.y = 0.3 + Math.max(0, Math.sin(this.walk * 1.6)) * 0.08 * run;
    this.feet[1].position.y = 0.3 + Math.max(0, -Math.sin(this.walk * 1.6)) * 0.08 * run;
    const air = !p.grounded;
    const armBase = air ? (p.vy > 0 ? -2.4 : -1.6) : 0;
    this.arms[0].rotation.x = -sw * 0.8 + (air ? 0 : 0); this.arms[1].rotation.x = sw * 0.8;
    this.arms[0].rotation.z = air ? armBase * -0.45 : 0.1; this.arms[1].rotation.z = air ? armBase * 0.45 : -0.1;
    this.body.position.y = 0.72 + Math.abs(Math.sin(this.walk * 1.6)) * 0.04 * run;
    this.head.rotation.z = Math.sin(this.walk * 0.8) * 0.06 * run;
    // squash & stretch spring
    if (opts.landed) this.squashV -= Math.min(6, 1.5 + opts.landSpeed * 0.18);
    if (opts.jumped) this.squashV += 4;
    // sub-step the spring: one explicit step is unstable above ~90 ms frames,
    // which made the body balloon to fill the screen after a frame hitch.
    const springSteps = Math.max(1, Math.ceil(dt / (1 / 120)));
    const sdt = dt / springSteps;
    for (let i = 0; i < springSteps; i++) {
      this.squashV += (-this.squash * 180 - this.squashV * 14) * sdt;
      this.squash += this.squashV * sdt;
    }
    if (!Number.isFinite(this.squash) || !Number.isFinite(this.squashV)) { this.squash = 0; this.squashV = 0; }
    this.squash = Math.max(-0.35, Math.min(0.35, this.squash));
    let stretch = this.squash;
    if (air) stretch += Math.max(-0.1, Math.min(0.14, p.vy * 0.008));
    const sy = 1 + stretch, sxz = 1 - stretch * 0.5;
    this.pivot.scale.set(sxz, sy, sxz);
    // wind-up key and clock hands
    this.keySpin += dt * (opts.rewinding ? -14 : 3 + sp * 0.4);
    this.key.rotation.z = this.keySpin;
    this.clockT += dt * (opts.rewinding ? -12 : 1);
    this.hand1.rotation.z = -this.clockT * 1.2; this.hand2.rotation.z = -this.clockT * 0.1;
    if (!this.ghost) this.eye.material.color.setHex(opts.rewinding ? 0xffd27a : opts.dazed ? 0xff6a4a : 0x8ff6ff);
  }

  setOpacity(alpha) {
    if (this.ghostMaterial) this.ghostMaterial.opacity = this.ghostBaseOpacity * alpha;
  }
}
