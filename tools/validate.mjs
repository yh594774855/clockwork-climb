// Level completability check.
// Builds each level with the game's own world code, samples every mechanism over time,
// and searches a graph of standable surfaces connected by jumps that the real controller
// (src/sim/player.js) can make. Brass<->chronoglass links may use a rewind phase shift.
import { LEVELS } from '../src/levels.js';
import { buildWorld, updateWorld } from '../src/sim/world.js';
import { makePlayer, stepPlayer, P } from '../src/sim/player.js';
import { ECHO_FADE } from '../src/sim/echo.js';

const DT = 1 / 120;

function simulate({ double = false, launchV = null }) {
  const W = { colliders: [{ id: 0, index: 0, type: 'box', cx: 0, cy: -50, cz: 0, hx: 1000, hy: 0.5, hz: 1000, yaw: 0, pcx: 0, pcy: -50, pcz: 0, pyaw: 0, solid: true, dyn: false, vx: 0, vy: 0, vz: 0 }], hazards: [], time: 0 };
  const p = makePlayer(0, -49.5, 0);
  p.canDouble = double;
  const ev = [];
  for (let i = 0; i < 60; i++) stepPlayer(p, { mx: 0, mz: 1, jumpPressed: false, jumpHeld: false }, W, DT, ev);
  W.colliders[0].solid = false;
  const z0 = p.z, y0 = p.y;
  if (launchV !== null) { p.vy = launchV; p.grounded = false; p.groundId = -1; p.jumpedFromGround = true; p.airJumps = double ? 1 : 0; }
  const pts = [];
  let dj = false;
  for (let i = 0; i < 600; i++) {
    let jp = launchV === null && i === 0;
    if (double && !dj && i > 5 && p.vy <= 0.5) { jp = true; dj = true; }
    stepPlayer(p, { mx: 0, mz: 1, jumpPressed: jp, jumpHeld: true }, W, DT, ev);
    pts.push({ dz: p.z - z0, dy: p.y - y0 });
    if (p.y < y0 - 20) break;
  }
  return pts;
}
const envCache = new Map();
function envelope(double, launchV) {
  const k = `${double}|${launchV}`;
  if (!envCache.has(k)) envCache.set(k, simulate({ double, launchV }));
  return envCache.get(k);
}
function reach(pts, dh) {
  let best = -Infinity;
  for (const q of pts) if (q.dy >= dh) best = Math.max(best, q.dz);
  return best;
}

// footprint helpers on a pose snapshot
function fpDist(s, x, z) {
  const dx = x - s.cx, dz = z - s.cz;
  if (s.type === 'cyl') return Math.max(0, Math.hypot(dx, dz) - s.r);
  const co = Math.cos(s.yaw), si = Math.sin(s.yaw);
  const lx = dx * co - dz * si, lz = dx * si + dz * co;
  return Math.hypot(Math.max(0, Math.abs(lx) - s.hx), Math.max(0, Math.abs(lz) - s.hz));
}
function boundary(s) {
  const pts = [];
  if (s.type === 'cyl') {
    for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; pts.push([s.cx + Math.sin(a) * s.r, s.cz + Math.cos(a) * s.r]); }
    pts.push([s.cx, s.cz]);
    return pts;
  }
  const co = Math.cos(s.yaw), si = Math.sin(s.yaw);
  const N = 8;
  for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
    if (i !== 0 && i !== N && j !== 0 && j !== N) continue;
    const lx = -s.hx + (2 * s.hx * i) / N, lz = -s.hz + (2 * s.hz * j) / N;
    pts.push([s.cx + lx * co + lz * si, s.cz - lx * si + lz * co]);
  }
  pts.push([s.cx, s.cz]);
  return pts;
}
function gapBetween(a, b) {
  let g = Infinity;
  for (const [x, z] of boundary(a)) g = Math.min(g, fpDist(b, x, z));
  for (const [x, z] of boundary(b)) g = Math.min(g, fpDist(a, x, z));
  return g;
}

function validateLevel(level, verbose) {
  const L = JSON.parse(JSON.stringify(level));
  const W = buildWorld(L);
  const double = !!(level.doubleJump || level.parts.some((p) => p.t === 'powerup' && p.kind === 'double'));
  const SAMPLES = 160, SPAN = 16;
  // pose snapshots per collider per sample (brass clock t = tf = sample time)
  const poses = W.colliders.map(() => []);
  for (let k = 0; k < SAMPLES; k++) {
    const t = (k / SAMPLES) * SPAN;
    updateWorld(W, t, t, DT);
    for (const gate of W.gates) {
      const c = gate.col;
      c.cx = gate.p[0]; c.cy = gate.p[1] - gate.s[1] / 2; c.cz = gate.p[2];
      c.solid = true;
    }
    W.colliders.forEach((c, i) => poses[i].push({ type: c.type, cx: c.cx, cy: c.cy, cz: c.cz, hx: c.hx, hz: c.hz, r: c.r, yaw: c.yaw, top: c.cy + c.hy }));
  }
  const baseSurf = W.colliders.filter((c) => c.solid && c.part?.t !== 'gate' && !(c.part && c.part.t === 'sweeper' && c.type === 'box'));
  const kind = (c) => (c.part?.t === 'gate' || !c.dyn ? 'static' : c.part.immune ? 'glass' : 'brass');
  const springV = (c) => (c.spring ? c.spring : null);
  const findUnder = (surf, x, y, z) => surf.find((c) => poses[c.index].some((s) => fpDist(s, x, z) < 0.01 && Math.abs(s.top - y) < 0.05));
  const goalP = level.parts.find((p) => p.t === 'goal').p;
  const start = findUnder(baseSurf, level.spawn[0], level.spawn[1], level.spawn[2]);
  if (!start) return { ok: false, msg: 'spawn not on a surface' };

  const MARGIN = 0.2;
  const edgeInfo = new Map();
  function canJump(a, b) {
    const ka = kind(a), kb = kind(b);
    const pa = poses[a.index], pb = poses[b.index];
    const env = envelope(double, springV(a));
    let best = null;
    const tryPair = (sa, sb, shift) => {
      const g = gapBetween(sa, sb);
      const dh = sb.top - sa.top;
      const need = g + MARGIN;
      const r = reach(env, dh);
      if (r >= need) {
        const slack = r - need;
        if (!best || slack > best.slack) best = { slack, gap: g, dh, shift };
      }
    };
    const statA = ka === 'static', statB = kb === 'static';
    if (statA && statB) tryPair(pa[0], pb[0], false);
    else if (statA || statB) { for (let k = 0; k < SAMPLES; k++) tryPair(pa[statA ? 0 : k], pb[statB ? 0 : k], false); }
    else if (ka === kb) { for (let k = 0; k < SAMPLES; k++) tryPair(pa[k], pb[k], false); }
    else if (process.argv.includes('--noshift')) { for (let k = 0; k < SAMPLES; k++) tryPair(pa[k], pb[k], false); }
    else { for (let i = 0; i < SAMPLES; i += 4) for (let j = 0; j < SAMPLES; j += 4) tryPair(pa[i], pb[j], true); }
    return best;
  }
  function search(surf) {
    const seen = new Map([[start.index, null]]);
    const q = [start];
    while (q.length) {
      const a = q.shift();
      for (const b of surf) {
        if (seen.has(b.index)) continue;
        const e = canJump(a, b);
        if (e) { seen.set(b.index, { from: a.index, ...e }); q.push(b); }
      }
    }
    return seen;
  }
  const noEcho = process.argv.includes('--noecho');
  const surf = [...baseSurf];
  let seen = search(surf);
  let addedGate = true;
  while (!noEcho && addedGate) {
    addedGate = false;
    for (const gate of W.gates) {
      if (surf.includes(gate.col) || !gate.requiresEcho) continue;
      const plate = gate.plate;
      const replayFits = gate.s[2] / P.SPEED <= ECHO_FADE;
      if (plate && replayFits && seen.has(plate.col.index)) {
        surf.push(gate.col);
        addedGate = true;
      }
    }
    if (addedGate) seen = search(surf);
  }
  const requiredGates = W.gates.filter((gate) => gate.requiresEcho);
  const gateChecks = requiredGates.map((gate) => {
    const linkedPlateReached = !!gate.plate && seen.has(gate.plate.col.index);
    const bridgeFitsEchoWindow = gate.s[2] / P.SPEED <= ECHO_FADE;
    return linkedPlateReached && bridgeFitsEchoWindow && surf.includes(gate.col);
  });
  const gatesOk = gateChecks.every(Boolean);
  const linkedPlatesOk = requiredGates.every((gate) => !!gate.plate && seen.has(gate.plate.col.index));
  const goalS = findUnder(surf, goalP[0], goalP[1], goalP[2]);
  if (!goalS) return { ok: false, msg: 'goal not on a surface', surf, seen, W, double };
  const ok = seen.has(goalS.index);
  // path
  const path = [];
  if (ok) { let cur = goalS.index; while (cur !== start.index) { const e = seen.get(cur); path.unshift({ to: cur, ...e }); cur = e.from; } }
  // gears
  const env = (c) => envelope(double, springV(c));
  const gearRes = W.pickups.map((g) => {
    for (const idx of seen.keys()) {
      const c = W.colliders[idx];
      for (const s of (c.dyn ? poses[idx] : [poses[idx][0]])) {
        const d = fpDist(s, g.x, g.z);
        const dhNeed = g.y - 2.15 - s.top;
        if (d <= reach(env(c), dhNeed) + 1.0 && g.y > s.top - 0.5) return true;
        if (d < 1.0 && dhNeed <= 0 && g.y > s.top - 0.5) return true;
      }
    }
    return false;
  });
  const cpRes = W.checkpoints.map((c) => {
    const support = findUnder(surf, c.x, c.y, c.z);
    return !!support && seen.has(support.index);
  });
  return { ok, path, gearRes, cpRes, gatesOk, linkedPlatesOk, W, double, nSurf: surf.length, reached: seen.size };
}

let allOk = true;
const noEcho = process.argv.includes('--noecho');
for (const level of LEVELS) {
  const r = validateLevel(level);
  if (!r.ok && !r.path) { console.log(`✗ ${level.name}: ${r.msg}`); allOk = false; continue; }
  const gearsOk = r.gearRes.every(Boolean), cpsOk = r.cpRes.every(Boolean);
  const echoProof = noEcho && level.parts.some((part) => part.t === 'gate' && part.requiresEcho);
  const exactGearCount = r.gearRes.length === 5;
  const expectedBlocked = echoProof && !r.ok && r.linkedPlatesOk;
  const pass = echoProof ? expectedBlocked : r.ok && gearsOk && exactGearCount && cpsOk && r.gatesOk;
  const status = echoProof ? (expectedBlocked ? 'echo required, reachable plate, no-echo route blocked' : 'no-echo proof failed') : `goal ${r.ok ? 'reachable' : 'UNREACHABLE'} via ${r.path.length} jumps; gears ${r.gearRes.filter(Boolean).length}/${r.gearRes.length}${exactGearCount ? '' : ' (expected 5)'}; checkpoints ${r.cpRes.filter(Boolean).length}/${r.cpRes.length}; echo gates ${r.gatesOk ? 'valid' : 'invalid'}; surfaces reached ${r.reached}/${r.nSurf}; double=${r.double}`;
  console.log(`${pass ? '✓' : '✗'} ${level.name}: ${status}`);
  if (echoProof) {
    if (!expectedBlocked) allOk = false;
    continue;
  }
  const tight = r.path.filter((e) => e.slack < 0.6);
  for (const e of r.path) {
    const c = r.W.colliders[e.to];
    const tag = `${c.part.t}${c.part.immune ? '(glass)' : ''}@${c.part.p.map((v) => v.toFixed(1)).join(',')}`;
    if (process.argv.includes('-v') || e.slack < 0.6 || e.shift) console.log(`   → ${tag.padEnd(34)} gap ${e.gap.toFixed(2)} dh ${e.dh.toFixed(2)} slack ${e.slack.toFixed(2)}${e.shift ? '  [needs rewind phase-shift]' : ''}`);
  }
  r.gearRes.forEach((g, i) => { if (!g) console.log('   gear unreachable at', r.W.pickups[i].part.p); });
  r.cpRes.forEach((g, i) => { if (!g) console.log('   checkpoint unreachable at', r.W.checkpoints[i].part.p); });
  if (!(r.ok && gearsOk && exactGearCount && cpsOk && r.gatesOk)) allOk = false;
}
console.log(allOk ? (noEcho ? '\nNO-ECHO PROOF PASSED' : '\nALL LEVELS COMPLETABLE') : '\nSOME LEVELS FAILED');
process.exit(allOk ? 0 : 1);
