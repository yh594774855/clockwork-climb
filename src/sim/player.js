// Character controller: vertical cylinder vs boxes (yaw-rotated) and cylinders.
// Coyote time, jump buffering, variable jump height, double jump, moving-platform carry.
export const P = {
  R: 0.35,
  H: 1.5,
  SPEED: 7.2,
  GROUND_ACCEL: 75,
  GROUND_DECEL: 65,
  AIR_ACCEL: 44,
  AIR_DECEL: 10,
  G_UP: 30,
  G_DOWN: 46,
  JUMP_V: 12.7,
  DJUMP_V: 11.2,
  JUMP_CUT: 0.45,
  MAX_FALL: 30,
  COYOTE: 0.14,
  BUFFER: 0.16,
  STEP: 0.32,
};

export function makePlayer(x, y, z, yaw = 0) {
  return {
    x, y, z, vx: 0, vy: 0, vz: 0, facing: yaw,
    grounded: false, groundId: -1, coyote: 1, jumpBuf: 0, airJumps: 0,
    canDouble: false, rising: false, jumpedFromGround: false, dazed: 0,
    landSpeed: 0, groundVel: [0, 0, 0],
  };
}

export function copyPlayer(src, dst = {}) {
  dst.x = src.x; dst.y = src.y; dst.z = src.z;
  dst.vx = src.vx; dst.vy = src.vy; dst.vz = src.vz;
  dst.facing = src.facing; dst.grounded = src.grounded; dst.groundId = src.groundId;
  dst.coyote = src.coyote; dst.jumpBuf = src.jumpBuf; dst.airJumps = src.airJumps;
  dst.canDouble = src.canDouble; dst.rising = src.rising; dst.jumpedFromGround = src.jumpedFromGround;
  dst.dazed = src.dazed; dst.landSpeed = src.landSpeed;
  dst.groundVel = src.groundVel ? src.groundVel.slice() : [0, 0, 0];
  return dst;
}

// Horizontal penetration of the player circle (x,z,R) into collider c, at the collider's current pose.
function horizPen(c, x, z, R, out) {
  const dx = x - c.cx, dz = z - c.cz;
  if (c.type === 'cyl') {
    const d = Math.hypot(dx, dz);
    const pen = R + c.r - d;
    if (pen <= 0) return false;
    if (d > 1e-6) { out.nx = dx / d; out.nz = dz / d; } else { out.nx = 1; out.nz = 0; }
    out.pen = pen;
    out.inside = d < c.r;
    return true;
  }
  const co = Math.cos(c.yaw), si = Math.sin(c.yaw);
  const lx = dx * co - dz * si;
  const lz = dx * si + dz * co;
  const qx = Math.max(-c.hx, Math.min(c.hx, lx));
  const qz = Math.max(-c.hz, Math.min(c.hz, lz));
  const ex = lx - qx, ez = lz - qz;
  const d2 = ex * ex + ez * ez;
  if (d2 >= R * R) return false;
  let nlx, nlz, pen;
  if (d2 > 1e-10) {
    const d = Math.sqrt(d2);
    nlx = ex / d; nlz = ez / d; pen = R - d;
    out.inside = false;
  } else {
    const bx = c.hx - Math.abs(lx), bz = c.hz - Math.abs(lz);
    if (bx < bz) { nlx = Math.sign(lx) || 1; nlz = 0; pen = R + bx; } else { nlx = 0; nlz = Math.sign(lz) || 1; pen = R + bz; }
    out.inside = true;
  }
  out.nx = nlx * co + nlz * si;
  out.nz = -nlx * si + nlz * co;
  out.pen = pen;
  return true;
}

// How far the player centre is from the collider footprint (<=0 means centre is over it)
function footprintDist(c, x, z) {
  const dx = x - c.cx, dz = z - c.cz;
  if (c.type === 'cyl') return Math.hypot(dx, dz) - c.r;
  const co = Math.cos(c.yaw), si = Math.sin(c.yaw);
  const lx = dx * co - dz * si, lz = dx * si + dz * co;
  const ex = Math.max(0, Math.abs(lx) - c.hx), ez = Math.max(0, Math.abs(lz) - c.hz);
  return Math.hypot(ex, ez);
}

const tmp = { nx: 0, nz: 0, pen: 0, inside: false };

function broad(c, x, z, R) {
  const ext = (c.type === 'cyl' ? c.r : Math.hypot(c.hx, c.hz)) + R + 0.5;
  return Math.abs(x - c.cx) < ext && Math.abs(z - c.cz) < ext;
}

/**
 * One fixed step. input: {mx, mz (world dir, |m|<=1), jumpPressed, jumpHeld}
 * Returns array of events (strings / objects) that happened this step.
 */
export function stepPlayer(p, input, W, dt, events) {
  const cols = W.colliders;
  // 1. carry with the platform we stand on
  if (p.grounded && p.groundId >= 0) {
    const c = cols[p.groundId];
    if (c && c.dyn) {
      const dyaw = c.yaw - c.pyaw;
      let rx = p.x - c.pcx, rz = p.z - c.pcz;
      if (dyaw !== 0) {
        const co = Math.cos(dyaw), si = Math.sin(dyaw);
        const nx = rx * co + rz * si, nz = -rx * si + rz * co;
        rx = nx; rz = nz;
        p.facing += dyaw;
      }
      const nx = c.cx + rx, nz = c.cz + rz;
      p.groundVel[0] = (nx - p.x) / dt; p.groundVel[2] = (nz - p.z) / dt; p.groundVel[1] = c.vy;
      p.x = nx; p.z = nz;
      p.y += c.cy - c.pcy;
    } else { p.groundVel[0] = p.groundVel[1] = p.groundVel[2] = 0; }
  }

  // 2. timers
  p.coyote = p.grounded ? 0 : p.coyote + dt;
  if (input.jumpPressed) p.jumpBuf = P.BUFFER; else p.jumpBuf = Math.max(0, p.jumpBuf - dt);
  if (p.dazed > 0) p.dazed -= dt;

  // 3. horizontal control
  let mx = input.mx, mz = input.mz;
  if (p.dazed > 0) { mx = 0; mz = 0; }
  const mlen = Math.hypot(mx, mz);
  const tx = mx * P.SPEED, tz = mz * P.SPEED;
  let accel;
  if (p.grounded) accel = mlen > 0.01 ? P.GROUND_ACCEL : P.GROUND_DECEL;
  else accel = mlen > 0.01 ? P.AIR_ACCEL : P.AIR_DECEL;
  if (p.dazed > 0) accel = 2;
  let ddx = tx - p.vx, ddz = tz - p.vz;
  const dl = Math.hypot(ddx, ddz);
  const maxd = accel * dt;
  if (dl > maxd) { ddx *= maxd / dl; ddz *= maxd / dl; }
  p.vx += ddx; p.vz += ddz;
  if (mlen > 0.1) {
    const target = Math.atan2(mx, mz);
    let d = target - p.facing;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    p.facing += d * Math.min(1, dt * 16);
  }

  // 4. jumping
  if (p.jumpBuf > 0 && p.dazed <= 0) {
    const coyoteOk = !p.grounded && p.coyote < P.COYOTE && !p.jumpedFromGround;
    if (p.grounded || coyoteOk) {
      p.vy = P.JUMP_V + Math.max(0, p.groundVel[1]);
      p.vx += p.groundVel[0] * 0.85; p.vz += p.groundVel[2] * 0.85;
      p.grounded = false; p.groundId = -1; p.jumpBuf = 0; p.rising = true; p.jumpedFromGround = true;
      p.airJumps = p.canDouble ? 1 : 0;
      events.push('jump');
    } else if (input.jumpPressed && p.airJumps > 0) {
      p.vy = P.DJUMP_V; p.airJumps--; p.jumpBuf = 0; p.rising = true;
      events.push('djump');
    }
  }
  // variable jump height
  if (p.rising && !input.jumpHeld && p.vy > 0) { p.vy *= P.JUMP_CUT; p.rising = false; }
  if (p.vy <= 0) p.rising = false;

  // 5. gravity
  const g = p.vy > 0 ? P.G_UP : P.G_DOWN;
  p.vy = Math.max(p.vy - g * dt, -P.MAX_FALL);

  // 6. integrate and collide
  const prevBottom = p.y;
  const prevTop = p.y + P.H;
  p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;

  let landed = null;
  const wasGrounded = p.grounded;
  for (let iter = 0; iter < 3; iter++) {
    let any = false;
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      if (!c.solid || !broad(c, p.x, p.z, P.R)) continue;
      const top = c.cy + c.hy, bot = c.cy - c.hy;
      const pb = p.y, pt = p.y + P.H;
      if (pt <= bot || pb >= top) continue;
      if (!horizPen(c, p.x, p.z, P.R, tmp)) continue;
      const upDepth = top - pb;
      const downDepth = pt - bot;
      const cPrevTop = c.pcy + c.hy;
      const cPrevBot = c.pcy - c.hy;
      const fromAbove = prevBottom >= cPrevTop - 0.03;
      const stepUp = upDepth <= P.STEP && p.vy <= 0.5 && (wasGrounded || upDepth < tmp.pen + 0.05);
      if (fromAbove || stepUp) {
        p.y = top;
        if (p.vy < 0) { p.landSpeed = -p.vy; p.vy = 0; }
        landed = c;
        any = true;
      } else if (prevTop <= cPrevBot + 0.05 && (p.vy > 0 || c.vy < 0)) {
        p.y -= downDepth;
        p.vy = Math.min(p.vy, c.vy, 0);
        p.rising = false;
        if (c.vy < -0.5 && wasGrounded) events.push('crush'); else events.push('bonk');
        any = true;
      } else {
        p.x += tmp.nx * tmp.pen; p.z += tmp.nz * tmp.pen;
        const vn = p.vx * tmp.nx + p.vz * tmp.nz;
        if (vn < 0) { p.vx -= vn * tmp.nx; p.vz -= vn * tmp.nz; }
        any = true;
      }
    }
    if (!any) break;
  }

  // 7. ground probe (keeps us grounded on gently descending platforms and edges)
  if (!landed && p.vy <= 0) {
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      if (!c.solid || !broad(c, p.x, p.z, P.R)) continue;
      const top = c.cy + c.hy;
      const gap = p.y - top;
      if (gap < -0.02 || gap > (wasGrounded ? 0.12 : 0.04)) continue;
      if (footprintDist(c, p.x, p.z) > P.R * 0.92) continue;
      p.y = top; if (p.vy < 0) p.vy = 0;
      landed = c;
      break;
    }
  }

  if (landed) {
    if (!wasGrounded) {
      events.push({ type: 'land', speed: p.landSpeed });
    }
    p.grounded = true; p.groundId = landed.index; p.jumpedFromGround = false; p.rising = false;
    p.airJumps = p.canDouble ? 1 : 0;
    if (landed.spring) {
      p.vy = landed.spring; p.grounded = false; p.groundId = -1; p.jumpedFromGround = true;
      p.airJumps = p.canDouble ? 1 : 0;
      events.push({ type: 'spring', part: landed.part });
    } else if (landed.crumble) {
      const part = landed.part;
      if (part.trig === null) { part.trig = W.time; events.push({ type: 'crumble', part }); }
    }
  } else {
    if (wasGrounded && p.vy <= 0) { // walked off a ledge: keep platform momentum
      p.vx += p.groundVel[0] * 0.7; p.vz += p.groundVel[2] * 0.7;
    }
    p.grounded = false; p.groundId = -1;
  }

  // 8. crush test: still deeply inside something solid
  for (let i = 0; i < cols.length; i++) {
    const c = cols[i];
    if (!c.solid || !broad(c, p.x, p.z, P.R)) continue;
    const top = c.cy + c.hy, bot = c.cy - c.hy;
    if (p.y + P.H - 0.35 <= bot || p.y + 0.35 >= top) continue;
    if (horizPen(c, p.x, p.z, P.R * 0.5, tmp) && tmp.inside) { events.push('crush'); break; }
  }

  // 9. hazards
  for (const hz of W.hazards) {
    const cy = Math.max(p.y + P.R, Math.min(p.y + P.H - P.R, hz.y));
    const dx = p.x - hz.x, dy = cy - hz.y, dz = p.z - hz.z;
    if (dx * dx + dy * dy + dz * dz < (hz.r + P.R) ** 2) {
      if (p.dazed > 0.2) continue;
      let kx = hz.tx * 0.8 + dx * 0.4, kz = hz.tz * 0.8 + dz * 0.4;
      const kl = Math.hypot(kx, kz) || 1;
      p.vx = (kx / kl) * 15; p.vz = (kz / kl) * 15; p.vy = 9;
      p.grounded = false; p.groundId = -1; p.dazed = 0.45; p.rising = false;
      events.push('hit');
    }
  }
}
