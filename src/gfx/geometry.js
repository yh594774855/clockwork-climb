import * as THREE from 'three';

// Box with UVs scaled to world size so textures tile evenly on any platform.
export function boxGeo(w, h, d, tile = 2) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) {
    const [su, sv] = dims[f];
    for (let i = 0; i < 4; i++) {
      const k = f * 4 + i;
      uv.setXY(k, uv.getX(k) * Math.max(0.5, su / tile), uv.getY(k) * Math.max(0.5, sv / tile));
    }
  }
  return g;
}

export function cylGeo(r, h, seg = 24, tile = 2, open = false) {
  const g = new THREE.CylinderGeometry(r, r, h, seg, 1, open);
  const uv = g.attributes.uv;
  const circ = Math.PI * 2 * r;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.max(1, Math.round(circ / tile)), uv.getY(i) * Math.max(0.5, h / tile));
  return g;
}

// Toothed gear outline (optionally with spoke windows), extruded along +z then laid flat.
const gearCache = new Map();
export function gearGeo(r, thick, opts = {}) {
  const teeth = opts.teeth || Math.max(8, Math.round(r * 7));
  const spokes = opts.spokes || 0;
  const key = `${r.toFixed(2)}|${thick}|${teeth}|${spokes}|${opts.flat !== false}|${opts.bevel ?? 1}`;
  if (gearCache.has(key)) return gearCache.get(key);
  const toothH = Math.min(0.35, r * 0.16);
  const rIn = r - toothH;
  const shape = new THREE.Shape();
  const N = teeth;
  for (let i = 0; i < N; i++) {
    const a0 = (i / N) * Math.PI * 2;
    const da = (Math.PI * 2) / N;
    const pts = [
      [rIn, a0], [rIn, a0 + da * 0.18], [r, a0 + da * 0.3], [r, a0 + da * 0.62], [rIn, a0 + da * 0.74],
    ];
    pts.forEach(([rad, a], j) => {
      const x = Math.cos(a) * rad, y = Math.sin(a) * rad;
      if (i === 0 && j === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
    });
  }
  shape.closePath();
  if (spokes > 0) {
    const rimIn = rIn * 0.78, hubR = Math.max(0.25, r * 0.22);
    for (let s = 0; s < spokes; s++) {
      const a0 = (s / spokes) * Math.PI * 2;
      const da = (Math.PI * 2) / spokes;
      const spokeW = Math.min(0.5, r * 0.12);
      const aPadOut = spokeW / rimIn, aPadIn = spokeW / (hubR + spokeW);
      const hole = new THREE.Path();
      const steps = 10;
      for (let k = 0; k <= steps; k++) {
        const a = a0 + aPadOut + ((da - 2 * aPadOut) * k) / steps;
        const x = Math.cos(a) * rimIn, y = Math.sin(a) * rimIn;
        if (k === 0) hole.moveTo(x, y); else hole.lineTo(x, y);
      }
      for (let k = steps; k >= 0; k--) {
        const a = a0 + aPadIn + ((da - 2 * aPadIn) * k) / steps;
        hole.lineTo(Math.cos(a) * (hubR + spokeW), Math.sin(a) * (hubR + spokeW));
      }
      hole.closePath();
      shape.holes.push(hole);
    }
  }
  const bevel = (opts.bevel ?? 1) ? Math.min(0.06, thick * 0.2) : 0;
  const g = new THREE.ExtrudeGeometry(shape, { depth: thick - bevel * 2, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, curveSegments: 4 });
  g.translate(0, 0, -(thick - bevel * 2) / 2);
  if (opts.flat !== false) g.rotateX(-Math.PI / 2); // thickness along y, top at +thick/2
  // planar uv scaling for texture density
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.5, uv.getY(i) * 0.5);
  g.computeVertexNormals();
  g.userData.cached = true;
  gearCache.set(key, g);
  return g;
}

export function helixGeo(radius, height, turns, tube) {
  class Helix extends THREE.Curve {
    getPoint(t, target = new THREE.Vector3()) {
      const a = t * turns * Math.PI * 2;
      return target.set(Math.cos(a) * radius, t * height, Math.sin(a) * radius);
    }
  }
  return new THREE.TubeGeometry(new Helix(), Math.round(turns * 24), tube, 6, false);
}
