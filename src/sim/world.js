// Level runtime: turns level part definitions into colliders, hazards and triggers,
// and moves the clockwork on two clocks: `t` (brass, rewinds with the player) and
// `tf` (chronoglass, never rewinds).
export const TAU = Math.PI * 2;

const frac = (x) => x - Math.floor(x);
const smooth = (u) => 0.5 - 0.5 * Math.cos(Math.PI * u);

export function pistonCurve(u, rest, ext, hold) {
  // rest at 0, slam out (ease-in), hold at 1, slow retract
  if (u < rest) return 0;
  u -= rest;
  if (u < ext) { const k = u / ext; return k * k; }
  u -= ext;
  if (u < hold) return 1;
  u -= hold;
  const r = 1 - rest - ext - hold;
  return 1 - smooth(Math.min(1, u / r));
}

let uid = 0;

function makeBox(cx, cy, cz, hx, hy, hz, yaw = 0) {
  return { id: uid++, type: 'box', cx, cy, cz, hx, hy, hz, r: 0, yaw, pcx: cx, pcy: cy, pcz: cz, pyaw: yaw, solid: true, dyn: false, vx: 0, vy: 0, vz: 0 };
}
function makeCyl(cx, cy, cz, r, hy, yaw = 0) {
  return { id: uid++, type: 'cyl', cx, cy, cz, hx: r, hy, hz: r, r, yaw, pcx: cx, pcy: cy, pcz: cz, pyaw: yaw, solid: true, dyn: false, vx: 0, vy: 0, vz: 0 };
}

export function buildWorld(level) {
  uid = 0;
  const W = {
    level,
    colliders: [],
    dynamics: [],
    hazards: [],
    pickups: [], // golden gears
    cogs: [], // small meter refills
    checkpoints: [],
    plates: [],
    plateById: new Map(),
    gates: [],
    plateActivated: false,
    springs: [],
    crumbles: [],
    hints: [],
    goal: null,
    powerups: [],
    killY: Infinity,
    minY: Infinity,
  };
  const add = (c, part) => { c.part = part; c.index = W.colliders.length; W.colliders.push(c); return c; };

  for (const part of level.parts) {
    const p = part.p;
    switch (part.t) {
      case 'box': {
        const [w, h, d] = part.s;
        const c = add(makeBox(p[0], p[1] - h / 2, p[2], w / 2, h / 2, d / 2, part.yaw || 0), part);
        W.minY = Math.min(W.minY, p[1] - h);
        part.col = c;
        break;
      }
      case 'cyl': {
        const c = add(makeCyl(p[0], p[1] - part.h / 2, p[2], part.r, part.h / 2), part);
        W.minY = Math.min(W.minY, p[1] - part.h);
        part.col = c;
        break;
      }
      case 'gear': {
        const h = part.h || 0.5;
        const c = add(makeCyl(p[0], p[1] - h / 2, p[2], part.r, h / 2), part);
        c.dyn = true;
        part.col = c;
        W.dynamics.push(part);
        W.minY = Math.min(W.minY, p[1] - 3);
        break;
      }
      case 'mover':
      case 'piston': {
        const [w, h, d] = part.s;
        const c = add(makeBox(p[0], p[1] - h / 2, p[2], w / 2, h / 2, d / 2, part.yaw || 0), part);
        c.dyn = true;
        part.col = c;
        W.dynamics.push(part);
        const a = part.a;
        W.minY = Math.min(W.minY, p[1] - h + Math.min(0, a[1]));
        break;
      }
      case 'pendulum': {
        const [w, h, d] = part.s;
        const c = add(makeBox(p[0], p[1] - part.len - h / 2, p[2], w / 2, h / 2, d / 2), part);
        c.dyn = true;
        part.col = c;
        W.dynamics.push(part);
        W.minY = Math.min(W.minY, p[1] - part.len - 1);
        break;
      }
      case 'sweeper': {
        // rotating bar around a hub; p = floor point at hub, bar sits armY above it
        const armY = part.armY ?? 0.55;
        const c = add(makeBox(p[0], p[1] + armY, p[2], part.len, 0.22, 0.22, 0), part);
        c.dyn = true;
        part.col = c;
        const hub = add(makeCyl(p[0], p[1] + 0.5, p[2], 0.45, 0.5), part);
        part.hub = hub;
        W.dynamics.push(part);
        break;
      }
      case 'hammer': {
        const hz = { part, x: 0, y: 0, z: 0, r: part.hr || 0.95, dir: 1 };
        part.hz = hz;
        W.hazards.push(hz);
        W.dynamics.push(part);
        break;
      }
      case 'crumble': {
        const [w, h, d] = part.s;
        const c = add(makeBox(p[0], p[1] - h / 2, p[2], w / 2, h / 2, d / 2), part);
        c.crumble = true;
        part.col = c;
        part.trig = null;
        W.crumbles.push(part);
        W.minY = Math.min(W.minY, p[1] - h);
        break;
      }
      case 'plate': {
        const [w, h, d] = part.s;
        const c = add(makeBox(p[0], p[1] - h / 2, p[2], w / 2, h / 2, d / 2, part.yaw || 0), part);
        const plate = { part, col: c, active: false };
        part.col = c;
        part.active = false;
        W.plates.push(plate);
        W.plateById.set(part.id, plate);
        W.minY = Math.min(W.minY, p[1] - h);
        break;
      }
      case 'gate': {
        const [w, h, d] = part.s;
        const rise = part.rise ?? 1.5;
        const c = add(makeBox(p[0], p[1] - rise - h / 2, p[2], w / 2, h / 2, d / 2, part.yaw || 0), part);
        c.dyn = true;
        c.solid = false;
        part.col = c;
        part.f = 0;
        part.active = false;
        part.plate = null;
        W.gates.push(part);
        W.minY = Math.min(W.minY, p[1] - rise - h);
        break;
      }
      case 'spring': {
        const c = add(makeCyl(p[0], p[1] + 0.14, p[2], 0.6, 0.14), part);
        c.spring = part.power || 20;
        part.col = c;
        part.boing = -10;
        W.springs.push(part);
        break;
      }
      case 'gearpick': W.pickups.push({ part, x: p[0], y: p[1], z: p[2], taken: false, idx: W.pickups.length }); break;
      case 'cog': W.cogs.push({ part, x: p[0], y: p[1], z: p[2], respawnAt: -1 }); break;
      case 'checkpoint': W.checkpoints.push({ part, x: p[0], y: p[1], z: p[2], yaw: part.yaw || 0, active: false, idx: W.checkpoints.length }); break;
      case 'hint': W.hints.push({ part, x: p[0], y: p[1], z: p[2], text: part.text, yaw: part.yaw || 0 }); break;
      case 'goal': W.goal = { part, x: p[0], y: p[1], z: p[2] }; break;
      case 'powerup': W.powerups.push({ part, x: p[0], y: p[1], z: p[2], taken: false, kind: part.kind }); break;
      default: break; // decorations are handled by the renderer
    }
  }
  for (const gate of W.gates) gate.plate = W.plateById.get(gate.link) || null;
  W.killY = (level.killY ?? (W.minY - 8));
  return W;
}

function plateContains(plate, actor) {
  if (!actor || !actor.grounded) return false;
  const c = plate.col;
  if (Math.abs(actor.y - (c.cy + c.hy)) > 0.42) return false;
  const dx = actor.x - c.cx, dz = actor.z - c.cz;
  const co = Math.cos(c.yaw), si = Math.sin(c.yaw);
  const lx = dx * co - dz * si, lz = dx * si + dz * co;
  const ex = Math.max(0, Math.abs(lx) - c.hx), ez = Math.max(0, Math.abs(lz) - c.hz);
  return ex * ex + ez * ez <= 0.35 * 0.35;
}

// Plates are occupancy sensors. Echoes only participate here and never enter
// the collider list, so they cannot block, carry, or collide with the player.
export function updateEchoMechanisms(W, player, echo, dt) {
  W.plateActivated = false;
  W.activatedPlate = null;
  for (const plate of W.plates) {
    const wasActive = plate.active;
    plate.active = plateContains(plate, player) || (echo && echo.active && plateContains(plate, echo));
    plate.part.active = plate.active;
    if (plate.active && !wasActive) {
      W.plateActivated = true;
      W.activatedPlate = plate;
    }
  }

  for (const gate of W.gates) {
    const c = gate.col;
    const h = gate.s[1];
    const oldY = c.cy;
    const target = !!(gate.plate && gate.plate.active) ? 1 : 0;
    gate.active = target > 0;
    const speed = gate.speed ?? 5;
    gate.f += Math.max(-speed * dt, Math.min(speed * dt, target - gate.f));
    c.pcx = c.cx; c.pcy = oldY; c.pcz = c.cz; c.pyaw = c.yaw;
    c.cx = gate.p[0]; c.cz = gate.p[2];
    c.cy = gate.p[1] - h / 2 - (gate.rise ?? 1.5) * (1 - gate.f);
    c.solid = gate.f >= (gate.openAt ?? 0.72);
    c.vx = 0; c.vz = 0;
    c.vy = dt > 0 ? (c.cy - oldY) / dt : 0;
  }
}

// Move every mechanism to clocks t (brass) / tf (chronoglass).
export function updateWorld(W, t, tf, dt) {
  for (const part of W.dynamics) {
    const tt = part.immune ? tf : t;
    const ph = part.phase || 0;
    const c = part.col;
    if (c) { c.pcx = c.cx; c.pcy = c.cy; c.pcz = c.cz; c.pyaw = c.yaw; }
    const p = part.p;
    switch (part.t) {
      case 'gear': {
        c.yaw = (part.speed || 0.6) * tt + ph * TAU;
        break;
      }
      case 'mover': {
        const f = 0.5 - 0.5 * Math.cos(TAU * (tt / part.period + ph));
        const h = part.s[1];
        c.cx = p[0] + part.a[0] * f; c.cy = p[1] - h / 2 + part.a[1] * f; c.cz = p[2] + part.a[2] * f;
        part.f = f;
        break;
      }
      case 'piston': {
        const u = frac(tt / part.period + ph);
        const f = pistonCurve(u, part.rest ?? 0.35, part.ext ?? 0.08, part.hold ?? 0.25);
        const h = part.s[1];
        c.cx = p[0] + part.a[0] * f; c.cy = p[1] - h / 2 + part.a[1] * f; c.cz = p[2] + part.a[2] * f;
        part.f = f;
        break;
      }
      case 'pendulum':
      case 'hammer': {
        const th = part.amp * Math.sin(TAU * (tt / part.period + ph));
        part.theta = th;
        const s = Math.sin(th), co = Math.cos(th);
        const ox = part.axis === 'z' ? 0 : s * part.len;
        const oz = part.axis === 'z' ? s * part.len : 0;
        const oy = -co * part.len;
        if (part.t === 'pendulum') {
          const h = part.s[1];
          c.cx = p[0] + ox; c.cy = p[1] + oy - h / 2; c.cz = p[2] + oz;
        } else {
          const hz = part.hz;
          hz.x = p[0] + ox; hz.y = p[1] + oy; hz.z = p[2] + oz;
          const w = Math.cos(TAU * (tt / part.period + ph)); // sign of angular velocity
          hz.dir = w >= 0 ? 1 : -1;
          hz.tx = (part.axis === 'z' ? 0 : co) * hz.dir;
          hz.tz = (part.axis === 'z' ? co : 0) * hz.dir;
        }
        break;
      }
      case 'sweeper': {
        c.yaw = (part.speed || 1) * tt + ph * TAU;
        break;
      }
      default: break;
    }
    if (c && dt > 0) {
      c.vx = (c.cx - c.pcx) / dt; c.vy = (c.cy - c.pcy) / dt; c.vz = (c.cz - c.pcz) / dt;
      // big jumps (rewind / respawn) should not fling the player
      if (Math.abs(c.vx) + Math.abs(c.vy) + Math.abs(c.vz) > 60) { c.vx = c.vy = c.vz = 0; }
    }
  }
  // crumbling plates are functions of brass time since they were stepped on
  for (const part of W.crumbles) {
    const c = part.col;
    c.pcy = c.cy; c.pcx = c.cx; c.pcz = c.cz;
    if (part.trig !== null && t < part.trig - 1e-6) part.trig = null; // rewound before it broke
    const age = part.trig === null ? -1 : t - part.trig;
    part.age = age;
    c.solid = !(age > 0.55 && age < 3.6);
    if (age > 3.6) part.trig = null; // restored
  }
}

// Snap the brass clock without producing platform velocities (used after rewinds/respawns).
export function snapWorld(W, t, tf) {
  updateWorld(W, t, tf, 0);
  for (const c of W.colliders) { c.pcx = c.cx; c.pcy = c.cy; c.pcz = c.cz; c.pyaw = c.yaw; c.vx = c.vy = c.vz = 0; }
}
