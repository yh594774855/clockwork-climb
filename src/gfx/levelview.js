// Builds the visible level from the same part list the simulation uses, and keeps it in sync.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { getMaterials, matFor } from './materials.js';
import { boxGeo, cylGeo, gearGeo, helixGeo } from './geometry.js';
import { plaqueTexture } from './textures.js';

const UP = new THREE.Vector3(0, 1, 0);
const tmpV = new THREE.Vector3();

function glowSprite(color, size, opacity = 1) {
  const M = getMaterials();
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: M.tex.glow, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog: true }));
  s.scale.setScalar(size);
  return s;
}

export class LevelView {
  constructor(level, W, quality) {
    this.level = level;
    this.W = W;
    this.root = new THREE.Group();
    this.dyn = [];
    this.disposables = [];
    this.shadows = quality !== 'low';
    const M = getMaterials();
    this.M = M;

    const staticGeos = new Map(); // material key -> geometries
    const pushStatic = (key, geo, matrix) => {
      const g = geo.index ? geo.toNonIndexed() : geo.clone();
      g.applyMatrix4(matrix);
      if (!staticGeos.has(key)) staticGeos.set(key, []);
      staticGeos.get(key).push(g);
    };
    const mtx = (x, y, z, yaw = 0, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(UP, yaw), new THREE.Vector3(sx, sy, sz));

    const cols = W.colliders.filter((c) => !c.dyn && c.solid);
    // highest static surface below (x,z) under height y
    const supportEnd = (x, z, y, self) => {
      let best = -40 + y;
      for (const c of cols) {
        if (c === self) continue;
        const top = c.cy + c.hy;
        if (top >= y - 0.01) continue;
        const dx = x - c.cx, dz = z - c.cz;
        let inside;
        if (c.type === 'cyl') inside = Math.hypot(dx, dz) < c.r;
        else { const co = Math.cos(c.yaw), si = Math.sin(c.yaw); inside = Math.abs(dx * co - dz * si) < c.hx && Math.abs(dx * si + dz * co) < c.hz; }
        if (inside && top > best) best = top;
      }
      return best;
    };

    for (const part of level.parts) {
      const p = part.p;
      if (part.t === 'box') {
        const [w, h, d] = part.s;
        const yaw = part.yaw || 0;
        const key = part.m || 'stone';
        pushStatic(key, boxGeo(w, h, d), mtx(p[0], p[1] - h / 2, p[2], yaw));
        // trim around the top edge
        const trimKey = key === 'brass' ? 'copper' : 'brass';
        if (h <= 6) pushStatic(trimKey, boxGeo(w + 0.14, 0.16, d + 0.14, 1), mtx(p[0], p[1] - 0.095, p[2], yaw));
        // support column into the haze
        if (h < 6 && Math.min(w, d) >= 1.1) {
          const r = Math.max(0.22, Math.min(0.9, Math.min(w, d) * 0.18));
          const bottom = p[1] - h;
          const end = supportEnd(p[0], p[2], bottom, part.col);
          const len = bottom - end;
          if (len > 0.3) {
            pushStatic('iron', cylGeo(r, len, 12), mtx(p[0], bottom - len / 2, p[2]));
            for (let k = 1; k * 6 < len; k++) pushStatic('brass', cylGeo(r * 1.25, 0.25, 12, 1), mtx(p[0], bottom - k * 6, p[2]));
            if (Math.min(w, d) > 3) {
              // diagonal braces
              const br = boxGeo(0.18, Math.min(2.6, len), 0.18, 1);
              for (const s of [-1, 1]) pushStatic('iron', br, new THREE.Matrix4().compose(new THREE.Vector3(p[0] + s * (w / 2 - r) * 0.5, bottom - Math.min(2.6, len) / 2 + 0.1, p[2]), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, s * 0.55)), new THREE.Vector3(1, 1, 1)));
            }
          }
        }
      } else if (part.t === 'cyl') {
        const key = part.m || 'stone';
        pushStatic(key, cylGeo(part.r, part.h, 32), mtx(p[0], p[1] - part.h / 2, p[2]));
        pushStatic(key === 'brass' ? 'copper' : 'brass', cylGeo(part.r + 0.07, 0.16, 32, 1), mtx(p[0], p[1] - 0.095, p[2]));
        if (part.h < 10) {
          const bottom = p[1] - part.h;
          const end = supportEnd(p[0], p[2], bottom, part.col);
          const r = Math.max(0.25, Math.min(1.0, part.r * 0.3));
          if (bottom - end > 0.3) pushStatic('iron', cylGeo(r, bottom - end, 12), mtx(p[0], (bottom + end) / 2, p[2]));
        } else {
          // tall tower: decorative rings
          for (let y = p[1] - part.h + 3; y < p[1]; y += 4.5) pushStatic('brass', cylGeo(part.r + 0.12, 0.35, 32, 1), mtx(p[0], y, p[2]));
        }
      }
    }

    // merged static meshes: one draw call per material
    for (const [key, geos] of staticGeos) {
      const merged = mergeGeometries(geos, false);
      geos.forEach((g) => g.dispose());
      const mesh = new THREE.Mesh(merged, matFor(key));
      mesh.castShadow = this.shadows; mesh.receiveShadow = this.shadows;
      mesh.matrixAutoUpdate = false; mesh.updateMatrix();
      this.root.add(mesh);
      this.disposables.push(merged);
    }

    for (const part of level.parts) this.buildDynamic(part);
    this.buildPickups();
    this.root.traverse((o) => { if (o.isMesh && o.userData.shadow !== false) { o.castShadow = this.shadows; o.receiveShadow = this.shadows; } });
  }

  addMesh(geo, mat, parent = this.root) {
    const m = new THREE.Mesh(geo, mat);
    parent.add(m);
    return m;
  }

  buildDynamic(part) {
    const M = this.M;
    const p = part.p;
    const immune = !!part.immune;
    const body = (s, m) => {
      const g = new THREE.Group();
      const geo = boxGeo(s[0], s[1], s[2]);
      this.disposables.push(geo);
      g.add(new THREE.Mesh(geo, matFor(m, immune)));
      const rim = boxGeo(s[0] + 0.12, 0.12, s[2] + 0.12, 1);
      this.disposables.push(rim);
      const r = new THREE.Mesh(rim, immune ? M.glassRim : (m === 'brass' ? M.copper : M.brass));
      r.position.y = s[1] / 2 - 0.075;
      g.add(r);
      return g;
    };
    switch (part.t) {
      case 'gear': {
        const g = new THREE.Group();
        const disc = new THREE.Mesh(gearGeo(part.r, part.h || 0.5, { teeth: Math.round(part.r * 6) }), immune ? M.glass : M.brass);
        g.add(disc);
        const cap = new THREE.Mesh(gearGeo(part.r * 0.35, 0.2, { teeth: 8 }), immune ? M.glassRim : M.copper);
        cap.position.y = (part.h || 0.5) / 2 + 0.02; cap.userData.shadow = false;
        g.add(cap);
        // spoke grooves (decor)
        for (let i = 0; i < 4; i++) {
          const sp = new THREE.Mesh(boxGeo(part.r * 1.5, 0.06, 0.18, 1), M.dark);
          sp.rotation.y = (i / 4) * Math.PI; sp.position.y = (part.h || 0.5) / 2 + 0.01;
          g.add(sp);
        }
        const axle = new THREE.Mesh(cylGeo(0.3, 24, 10), M.iron);
        axle.position.set(p[0], p[1] - 12.3, p[2]);
        this.root.add(axle);
        this.root.add(g);
        this.dyn.push({ part, sync: () => { const c = part.col; g.position.set(c.cx, c.cy, c.cz); g.rotation.y = c.yaw; } });
        break;
      }
      case 'mover': {
        const g = body(part.s, part.m || 'copper');
        const under = new THREE.Mesh(gearGeo(Math.min(part.s[0], part.s[2]) * 0.38, 0.25, { teeth: 10 }), immune ? M.glassRim : M.iron);
        under.position.y = -part.s[1] / 2 - 0.14;
        g.add(under);
        this.root.add(g);
        this.dyn.push({ part, sync: (t, tf) => { const c = part.col; g.position.set(c.cx, c.cy, c.cz); under.rotation.y = (immune ? tf : t) * 2; } });
        break;
      }
      case 'piston': {
        const s = part.s;
        const isStomp = part.a[1] < 0;
        const m = matFor(part.m || 'iron', immune);
        const g = new THREE.Group();
        const geo = boxGeo(s[0], s[1], s[2]);
        this.disposables.push(geo);
        const mats = isStomp && !immune ? [m, m, m, M.hazard, m, m] : m;
        g.add(new THREE.Mesh(geo, mats));
        const rim = new THREE.Mesh(boxGeo(s[0] + 0.12, 0.14, s[2] + 0.12, 1), immune ? M.glassRim : M.brass);
        rim.position.y = s[1] / 2 - 0.085; g.add(rim);
        if (isStomp) { const rim2 = rim.clone(); rim2.position.y = -s[1] / 2 + 0.07; g.add(rim2); }
        this.root.add(g);
        const dir = new THREE.Vector3(...part.a).normalize();
        const half = Math.abs(dir.x) * s[0] / 2 + Math.abs(dir.y) * s[1] / 2 + Math.abs(dir.z) * s[2] / 2;
        const base = new THREE.Vector3(p[0], p[1] - s[1] / 2, p[2]);
        const anchor = base.clone().addScaledVector(dir, -(half + 1.4));
        const rodGeo = cylGeo(0.2, 1, 10);
        this.disposables.push(rodGeo);
        const rod = new THREE.Mesh(rodGeo, M.brass);
        this.root.add(rod);
        if (isStomp) {
          const housing = new THREE.Mesh(boxGeo(s[0] * 0.8, 1.2, s[2] * 0.8), M.iron);
          housing.position.copy(anchor).addScaledVector(dir, -0.2);
          this.root.add(housing);
          const beam = new THREE.Mesh(boxGeo(6, 0.5, 0.6), M.iron);
          beam.position.copy(anchor).addScaledVector(dir, -0.9);
          this.root.add(beam);
        }
        const q = new THREE.Quaternion().setFromUnitVectors(UP, dir);
        rod.quaternion.copy(q);
        this.dyn.push({ part, sync: () => {
          const c = part.col; g.position.set(c.cx, c.cy, c.cz);
          const len = tmpV.set(c.cx, c.cy, c.cz).distanceTo(anchor);
          rod.position.set((c.cx + anchor.x) / 2, (c.cy + anchor.y) / 2, (c.cz + anchor.z) / 2);
          rod.scale.set(1, Math.max(0.01, len), 1);
        } });
        break;
      }
      case 'pendulum':
      case 'hammer': {
        const pivot = new THREE.Group();
        pivot.position.set(p[0], p[1], p[2]);
        this.root.add(pivot);
        const hub = new THREE.Mesh(gearGeo(0.7, 0.4, { teeth: 10, flat: false }), immune ? M.glassRim : M.brass);
        if (part.axis === 'z') hub.rotation.y = Math.PI / 2;
        pivot.add(hub);
        const swing = new THREE.Group();
        pivot.add(swing);
        const rod = new THREE.Mesh(boxGeo(0.16, part.len, 0.16, 1), immune ? M.glassRim : M.iron);
        rod.position.y = -part.len / 2;
        swing.add(rod);
        // support beam above the pivot
        const beam = new THREE.Mesh(boxGeo(part.axis === 'z' ? 4.5 : 0.6, 0.5, part.axis === 'z' ? 0.6 : 4.5), M.iron);
        beam.position.set(p[0], p[1] + 0.5, p[2]);
        this.root.add(beam);
        let head = null;
        if (part.t === 'hammer') {
          head = new THREE.Group();
          const hm = immune ? M.glass : M.red;
          const cyl = new THREE.Mesh(cylGeo(0.62, 1.7, 20), hm);
          cyl.rotation.z = Math.PI / 2;
          if (part.axis === 'z') cyl.rotation.set(Math.PI / 2, 0, 0);
          head.add(cyl);
          for (const s of [-0.7, 0.7]) {
            const band = new THREE.Mesh(cylGeo(0.66, 0.16, 20, 1), immune ? M.glassRim : M.brass);
            band.rotation.copy(cyl.rotation);
            if (part.axis === 'z') band.position.z = s; else band.position.x = s;
            head.add(band);
          }
          head.position.y = -part.len;
          swing.add(head);
          this.dyn.push({ part, sync: () => {
            if (part.axis === 'z') swing.rotation.x = -part.theta; else swing.rotation.z = part.theta;
          } });
        } else {
          const plat = body(part.s, part.m || 'brass');
          this.root.add(plat);
          // short chains to the platform corners are implied by the rod; add a little gear under the plate
          const under = new THREE.Mesh(gearGeo(0.6, 0.2, { teeth: 9 }), immune ? M.glassRim : M.iron);
          under.position.y = -part.s[1] / 2 - 0.1;
          plat.add(under);
          this.dyn.push({ part, sync: () => {
            if (part.axis === 'z') swing.rotation.x = -part.theta; else swing.rotation.z = part.theta;
            const c = part.col; plat.position.set(c.cx, c.cy, c.cz);
          } });
        }
        break;
      }
      case 'sweeper': {
        const g = new THREE.Group();
        const bar = new THREE.Mesh(boxGeo(part.len * 2, 0.44, 0.44, 1), immune ? M.glass : M.hazard);
        g.add(bar);
        const cap = new THREE.Mesh(boxGeo(0.5, 0.5, 0.5, 1), M.brass);
        cap.position.x = part.len; g.add(cap);
        const cap2 = cap.clone(); cap2.position.x = -part.len; g.add(cap2);
        const armY = part.armY ?? 0.55;
        g.position.set(p[0], p[1] + armY, p[2]);
        this.root.add(g);
        const hub = new THREE.Mesh(cylGeo(0.45, 1.0, 16), M.iron);
        hub.position.set(p[0], p[1] + 0.5, p[2]);
        this.root.add(hub);
        const top = new THREE.Mesh(gearGeo(0.6, 0.2, { teeth: 9 }), M.brass);
        top.position.y = 0.32;
        g.add(top);
        this.dyn.push({ part, sync: () => { g.rotation.y = part.col.yaw; } });
        break;
      }
      case 'crumble': {
        const g = body(part.s, 'crumble');
        g.children[0].material = M.crumble;
        g.children[1].material = M.copper;
        this.root.add(g);
        const base = new THREE.Vector3(p[0], p[1] - part.s[1] / 2, p[2]);
        g.position.copy(base);
        this.dyn.push({ part, sync: () => {
          const age = part.age ?? -1;
          g.visible = true; g.scale.setScalar(1); g.rotation.set(0, 0, 0);
          g.position.copy(base);
          if (age >= 0 && age < 0.55) {
            const k = age / 0.55;
            g.position.x += (Math.random() - 0.5) * 0.08 * k; g.position.z += (Math.random() - 0.5) * 0.08 * k;
          } else if (age >= 0.55 && age < 3.6) {
            const f = age - 0.55;
            g.position.y -= 0.5 * 22 * f * f;
            g.rotation.set(f * 1.3, 0, f * 0.7);
            if (f > 1.4) g.visible = false;
            if (age > 3.25) { g.visible = true; g.position.copy(base); g.rotation.set(0, 0, 0); g.scale.setScalar((age - 3.25) / 0.35); }
          }
        } });
        break;
      }
      case 'plate': {
        const g = body(part.s, 'brass');
        g.position.set(p[0], p[1] - part.s[1] / 2, p[2]);
        const mark = new THREE.Mesh(gearGeo(0.42, 0.1, { teeth: 8 }), M.copper);
        mark.position.y = part.s[1] / 2 + 0.055;
        mark.userData.shadow = false;
        g.add(mark);
        const glow = glowSprite(0xffc15a, Math.max(part.s[0], part.s[2]) * 0.9, 0.8);
        glow.position.y = part.s[1] / 2 + 0.12;
        glow.visible = false;
        g.add(glow);
        this.root.add(g);
        this.dyn.push({ part, sync: (t, tf, now) => {
          glow.visible = part.active;
          if (part.active) glow.material.opacity = 0.55 + Math.sin(now * 7) * 0.18;
        } });
        break;
      }
      case 'gate': {
        const g = body(part.s, 'brass');
        const roller = new THREE.Mesh(gearGeo(Math.min(part.s[0], part.s[2]) * 0.28, 0.22, { teeth: 9 }), M.iron);
        roller.position.y = -part.s[1] / 2 - 0.16;
        roller.userData.shadow = false;
        g.add(roller);
        this.root.add(g);
        this.dyn.push({ part, sync: () => {
          const c = part.col;
          g.position.set(c.cx, c.cy, c.cz);
          roller.rotation.y = part.f * Math.PI * 2;
        } });
        break;
      }
      case 'spring': {
        const g = new THREE.Group();
        g.position.set(p[0], p[1] - 0.3, p[2]);
        const base = new THREE.Mesh(cylGeo(0.62, 0.16, 20, 1), M.iron); base.position.y = 0.08; g.add(base);
        const coil = new THREE.Mesh(helixGeo(0.4, 0.4, 4, 0.06), M.brass); coil.position.y = 0.12; g.add(coil);
        const pad = new THREE.Mesh(cylGeo(0.6, 0.1, 20, 1), M.hazard); pad.position.y = 0.55; g.add(pad);
        this.root.add(g);
        this.dyn.push({ part, sync: (t, tf, now) => {
          const k = Math.max(0, 1 - (now - part.boing) * 3);
          const s = 1 - 0.35 * Math.sin(Math.min(1, (now - part.boing) * 3) * Math.PI * 3) * k;
          coil.scale.y = s; pad.position.y = 0.12 + 0.43 * s;
        } });
        break;
      }
      case 'bggear': {
        const geo = gearGeo(part.r, Math.max(0.8, part.r * 0.12), { teeth: Math.round(part.r * 4.5), spokes: 6, flat: false, bevel: 0 });
        const mesh = new THREE.Mesh(geo, part.m === 'copper' ? M.bgCopper : M.bg);
        mesh.position.set(p[0], p[1], p[2]);
        if (part.axis === 'x') mesh.rotation.y = Math.PI / 2;
        mesh.userData.shadow = false;
        this.root.add(mesh);
        const hub = new THREE.Mesh(cylGeo(part.r * 0.18, Math.max(1.4, part.r * 0.2), 16), M.iron);
        hub.rotation.x = Math.PI / 2;
        mesh.add(hub);
        hub.userData.shadow = false;
        this.dyn.push({ part, bg: true, sync: (t, tf, now) => { mesh.rotation.z = now * part.speed; } });
        break;
      }
      default: break;
    }
  }

  buildPickups() {
    const M = this.M;
    const W = this.W;
    this.pickupObjs = W.pickups.map((pk) => {
      const g = new THREE.Group();
      g.position.set(pk.x, pk.y, pk.z);
      const gm = new THREE.Mesh(gearGeo(0.38, 0.14, { teeth: 10, flat: false, spokes: 4 }), M.gold);
      gm.userData.shadow = false;
      g.add(gm);
      g.add(glowSprite(0xffc04a, 2.2, 0.75));
      this.root.add(g);
      return g;
    });
    this.cogObjs = W.cogs.map((ck) => {
      const g = new THREE.Group();
      g.position.set(ck.x, ck.y, ck.z);
      const gm = new THREE.Mesh(gearGeo(0.22, 0.1, { teeth: 8, flat: false }), M.bronze);
      gm.userData.shadow = false;
      g.add(gm);
      g.add(glowSprite(0x7fe8ff, 1.1, 0.55));
      this.root.add(g);
      return g;
    });
    this.powerObjs = W.powerups.map((pw) => {
      const g = new THREE.Group();
      g.position.set(pw.x, pw.y, pw.z);
      for (const s of [-0.22, 0.22]) {
        const coil = new THREE.Mesh(helixGeo(0.16, 0.6, 5, 0.04), M.glassRim);
        coil.position.set(s, -0.3, 0); g.add(coil);
      }
      g.add(glowSprite(0x6ffff0, 2.6, 0.9));
      this.root.add(g);
      return g;
    });
    this.cpObjs = W.checkpoints.map((cp) => {
      const g = new THREE.Group();
      g.position.set(cp.x, cp.y, cp.z);
      const post = new THREE.Mesh(cylGeo(0.09, 1.9, 8, 1), M.iron); post.position.y = 0.95; g.add(post);
      const foot = new THREE.Mesh(gearGeo(0.4, 0.14, { teeth: 8 }), M.brass); foot.position.y = 0.07; g.add(foot);
      const arm = new THREE.Mesh(boxGeo(0.6, 0.07, 0.07, 1), M.iron); arm.position.set(0.25, 1.85, 0); g.add(arm);
      const lamp = new THREE.Mesh(cylGeo(0.17, 0.36, 10, 1), M.lampOff); lamp.position.set(0.5, 1.6, 0); g.add(lamp);
      const capm = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.18, 10), M.brass); capm.position.set(0.5, 1.86, 0); g.add(capm);
      const glow = glowSprite(0xffb040, 2.4, 0.9); glow.position.set(0.5, 1.6, 0); glow.visible = false; g.add(glow);
      this.root.add(g);
      return { g, lamp, glow };
    });
    // hints: brass-framed plaques on two posts
    this.hintObjs = W.hints.map((h) => {
      const g = new THREE.Group();
      g.position.set(h.x, h.y, h.z);
      g.rotation.y = h.yaw || 0;
      const tex = plaqueTexture(h.text);
      this.disposables.push(tex);
      const board = new THREE.Mesh(boxGeo(2.1, 1.05, 0.08, 2), M.wood);
      board.position.y = 1.35; g.add(board);
      const face = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 1.0), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, metalness: 0.2, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.28 }));
      face.position.set(0, 1.35, 0.045); g.add(face);
      this.disposables.push(face.material, face.geometry);
      for (const s of [-0.85, 0.85]) { const post = new THREE.Mesh(cylGeo(0.05, 0.9, 6, 1), M.iron); post.position.set(s, 0.45, 0); g.add(post); }
      this.root.add(g);
      return g;
    });
    // goal: the great mainspring
    if (W.goal) {
      const g = new THREE.Group();
      g.position.set(W.goal.x, W.goal.y, W.goal.z);
      const base = new THREE.Mesh(gearGeo(1.4, 0.3, { teeth: 14 }), M.brass); base.position.y = 0.15; g.add(base);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.3, 0.12, 10, 40), M.gold); ring.position.y = 1.7; g.add(ring);
      const ring2 = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.08, 8, 36), M.copper); ring2.position.y = 1.7; g.add(ring2);
      const core = new THREE.Mesh(gearGeo(0.55, 0.16, { teeth: 10, flat: false, spokes: 5 }), M.gold); core.position.y = 1.7; g.add(core);
      const beamMat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(0xffc45a) } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
        fragmentShader: 'uniform float uTime; uniform vec3 uColor; varying vec2 vUv; void main(){ float a=(1.0-vUv.y)*0.55; a*=0.75+0.25*sin(vUv.y*30.0-uTime*4.0); gl_FragColor=vec4(uColor*a,a); }',
      });
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.3, 14, 24, 1, true), beamMat);
      beam.position.y = 7; beam.userData.shadow = false; g.add(beam);
      this.disposables.push(beamMat);
      const glow = glowSprite(0xffd070, 5, 0.9); glow.position.y = 1.7; g.add(glow);
      this.root.add(g);
      this.goalObj = { g, ring, ring2, core, beamMat };
    }
  }

  sync(t, tf, now) {
    for (const d of this.dyn) d.sync(t, tf, now);
    const W = this.W;
    for (let i = 0; i < this.pickupObjs.length; i++) {
      const o = this.pickupObjs[i], pk = W.pickups[i];
      o.visible = !pk.taken;
      if (o.visible) { o.children[0].rotation.y = now * 2.2; o.position.y = pk.y + Math.sin(now * 2 + i) * 0.12; }
    }
    for (let i = 0; i < this.cogObjs.length; i++) {
      const o = this.cogObjs[i], ck = W.cogs[i];
      o.visible = ck.respawnAt < 0;
      if (o.visible) { o.children[0].rotation.y = -now * 3; o.position.y = ck.y + Math.sin(now * 2.5 + i * 1.7) * 0.1; }
    }
    for (let i = 0; i < this.powerObjs.length; i++) {
      const o = this.powerObjs[i];
      o.visible = !W.powerups[i].taken;
      o.rotation.y = now * 1.5; o.position.y = W.powerups[i].y + Math.sin(now * 2) * 0.15;
    }
    for (let i = 0; i < this.cpObjs.length; i++) {
      const o = this.cpObjs[i], cp = W.checkpoints[i];
      o.lamp.material = cp.active ? this.M.lampOn : this.M.lampOff;
      o.glow.visible = cp.active;
      if (cp.active) o.glow.material.opacity = 0.75 + Math.sin(now * 6) * 0.15;
    }
    if (this.goalObj) {
      const go = this.goalObj;
      go.ring.rotation.y = now * 0.8; go.ring2.rotation.x = now * 1.1; go.core.rotation.z = now * 2.0;
      go.beamMat.uniforms.uTime.value = now;
    }
  }

  dispose() {
    const seen = new Set();
    this.root.traverse((o) => {
      if ((o.isMesh) && o.geometry && !o.geometry.userData.cached && !seen.has(o.geometry)) { seen.add(o.geometry); o.geometry.dispose(); }
      if (o.isSprite && o.material) o.material.dispose();
    });
    for (const d of this.disposables) if (!seen.has(d) && d.dispose) d.dispose();
    this.root.removeFromParent();
  }
}
