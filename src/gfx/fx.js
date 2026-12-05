// Pooled particles in a single draw call, plus ambient dust and the rewind ghost trail.
import * as THREE from 'three';

const VS = `
attribute float aSize; attribute vec4 aColor;
varying vec4 vColor;
void main(){
  vColor = aColor;
  vec4 mv = modelViewMatrix * vec4(position,1.0);
  gl_PointSize = aSize * (uScale / -mv.z);
  gl_Position = projectionMatrix * mv;
}`;
const FS = `
varying vec4 vColor;
void main(){
  vec2 d = gl_PointCoord - 0.5;
  float r = length(d);
  if (r > 0.5) discard;
  float a = smoothstep(0.5, 0.0, r);
  gl_FragColor = vec4(vColor.rgb * a, vColor.a * a);
}`;

function makePoints(n, additive = true) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage));
  const mat = new THREE.ShaderMaterial({
    vertexShader: 'uniform float uScale;\n' + VS, fragmentShader: FS,
    uniforms: { uScale: { value: 400 } },
    transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  return pts;
}

export class Particles {
  constructor(max = 700) {
    this.max = max;
    this.points = makePoints(max);
    this.p = Array.from({ length: max }, () => ({ life: 0, max: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, g: 0, size: 1, r: 1, gg: 1, b: 1, drag: 0 }));
    this.cursor = 0;
  }
  setScale(h) { this.points.material.uniforms.uScale.value = h * 0.9; }
  emit(o) {
    const q = this.p[this.cursor]; this.cursor = (this.cursor + 1) % this.max;
    q.life = q.max = o.life ?? 0.6;
    q.x = o.x; q.y = o.y; q.z = o.z;
    q.vx = o.vx ?? 0; q.vy = o.vy ?? 0; q.vz = o.vz ?? 0;
    q.g = o.g ?? 0; q.size = o.size ?? 0.3; q.drag = o.drag ?? 1;
    const c = o.color ?? [1, 1, 1];
    q.r = c[0]; q.gg = c[1]; q.b = c[2];
  }
  burst(x, y, z, n, opts) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, u = Math.random() * 2 - 1, s = Math.sqrt(1 - u * u);
      const sp = (opts.speed ?? 3) * (0.4 + Math.random() * 0.6);
      this.emit({ x, y, z, vx: Math.cos(a) * s * sp, vy: u * sp * (opts.vyScale ?? 1) + (opts.up ?? 0), vz: Math.sin(a) * s * sp, life: (opts.life ?? 0.6) * (0.6 + Math.random() * 0.5), g: opts.g ?? 0, size: (opts.size ?? 0.3) * (0.6 + Math.random() * 0.6), color: opts.color, drag: opts.drag ?? 1.5 });
    }
  }
  ring(x, y, z, n, opts) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const sp = opts.speed ?? 3;
      this.emit({ x, y, z, vx: Math.cos(a) * sp, vy: opts.vy ?? 0.4, vz: Math.sin(a) * sp, life: opts.life ?? 0.4, size: opts.size ?? 0.3, color: opts.color, drag: opts.drag ?? 4, g: opts.g ?? 0 });
    }
  }
  update(dt) {
    const pos = this.points.geometry.attributes.position.array;
    const size = this.points.geometry.attributes.aSize.array;
    const col = this.points.geometry.attributes.aColor.array;
    for (let i = 0; i < this.max; i++) {
      const q = this.p[i];
      if (q.life > 0) {
        q.life -= dt;
        const k = Math.max(0, 1 - q.drag * dt);
        q.vx *= k; q.vy *= k; q.vz *= k;
        q.vy -= q.g * dt;
        q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
      }
      const alive = q.life > 0;
      const f = alive ? q.life / q.max : 0;
      pos[i * 3] = q.x; pos[i * 3 + 1] = q.y; pos[i * 3 + 2] = q.z;
      size[i] = alive ? q.size * (0.4 + 0.6 * f) : 0;
      col[i * 4] = q.r; col[i * 4 + 1] = q.gg; col[i * 4 + 2] = q.b; col[i * 4 + 3] = f;
    }
    const g = this.points.geometry;
    g.attributes.position.needsUpdate = true; g.attributes.aSize.needsUpdate = true; g.attributes.aColor.needsUpdate = true;
  }
}

// Ambient floating dust/sparks drifting around the camera
export class Dust {
  constructor(n = 350) {
    this.n = n;
    this.points = makePoints(n);
    const pos = this.points.geometry.attributes.position.array;
    const size = this.points.geometry.attributes.aSize.array;
    const col = this.points.geometry.attributes.aColor.array;
    this.seed = [];
    for (let i = 0; i < n; i++) {
      this.seed.push([Math.random() * 40 - 20, Math.random() * 24 - 8, Math.random() * 40 - 20, Math.random() * 6.28, 0.3 + Math.random()]);
      size[i] = 0.06 + Math.random() * 0.1;
      const warm = Math.random();
      col[i * 4] = 1; col[i * 4 + 1] = 0.75 + warm * 0.2; col[i * 4 + 2] = 0.45 + warm * 0.3; col[i * 4 + 3] = 0.35 + Math.random() * 0.4;
      pos[i * 3] = 0; pos[i * 3 + 1] = 0; pos[i * 3 + 2] = 0;
    }
    this.points.geometry.attributes.aSize.needsUpdate = true;
    this.points.geometry.attributes.aColor.needsUpdate = true;
  }
  setScale(h) { this.points.material.uniforms.uScale.value = h * 0.9; }
  update(now, center) {
    if (!this.points.visible) return;
    const pos = this.points.geometry.attributes.position.array;
    for (let i = 0; i < this.n; i++) {
      const s = this.seed[i];
      const x = s[0] + Math.sin(now * 0.2 * s[4] + s[3]) * 2 + now * 0.4;
      const y = s[1] + Math.sin(now * 0.31 * s[4] + s[3] * 2) * 1.5 + now * 0.15 * s[4];
      const z = s[2] + Math.cos(now * 0.17 * s[4] + s[3]) * 2;
      // wrap into a box around the centre
      pos[i * 3] = center.x + ((((x - center.x) % 40) + 60) % 40) - 20;
      pos[i * 3 + 1] = center.y + ((((y - center.y) % 24) + 36) % 24) - 8;
      pos[i * 3 + 2] = center.z + ((((z - center.z) % 40) + 60) % 40) - 20;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
  }
}

// Shows where the rewind will carry you
export class GhostTrail {
  constructor(n = 90) {
    this.n = n;
    this.points = makePoints(n);
    this.points.visible = false;
    const col = this.points.geometry.attributes.aColor.array;
    for (let i = 0; i < n; i++) { col[i * 4] = 1; col[i * 4 + 1] = 0.8; col[i * 4 + 2] = 0.4; col[i * 4 + 3] = 0; }
  }
  setScale(h) { this.points.material.uniforms.uScale.value = h * 0.9; }
  update(history, visible, now) {
    this.points.visible = visible && history.count > 1;
    if (!this.points.visible) return;
    const pos = this.points.geometry.attributes.position.array;
    const size = this.points.geometry.attributes.aSize.array;
    const col = this.points.geometry.attributes.aColor.array;
    const step = Math.max(1, Math.floor(history.count / this.n));
    for (let i = 0; i < this.n; i++) {
      const k = history.count - 1 - i * step;
      if (k < 0) { size[i] = 0; col[i * 4 + 3] = 0; continue; }
      const e = history.get(k);
      pos[i * 3] = e.p.x; pos[i * 3 + 1] = e.p.y + 0.8; pos[i * 3 + 2] = e.p.z;
      const f = 1 - i / this.n;
      size[i] = 0.18 + 0.12 * Math.sin(now * 10 - i * 0.5);
      col[i * 4 + 3] = 0.25 + 0.6 * f;
    }
    const g = this.points.geometry;
    g.attributes.position.needsUpdate = true; g.attributes.aSize.needsUpdate = true; g.attributes.aColor.needsUpdate = true;
  }
}
