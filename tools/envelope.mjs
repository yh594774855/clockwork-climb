// Compute the jump envelope of the real controller on flat ground.
import { makePlayer, stepPlayer, P } from '../src/sim/player.js';

export function trajectory(double = false, dtSteps = 120) {
  const dt = 1 / 120;
  const W = { colliders: [{ id: 0, index: 0, type: 'box', cx: 0, cy: -50, cz: 0, hx: 1000, hy: 0.5, hz: 1000, yaw: 0, pcx: 0, pcy: -50, pcz: 0, pyaw: 0, solid: true, dyn: false, vx: 0, vy: 0, vz: 0 }], hazards: [], time: 0 };
  const p = makePlayer(0, -49.5, 0);
  p.canDouble = double;
  const ev = [];
  // run up to full speed on the ground
  for (let i = 0; i < 60; i++) stepPlayer(p, { mx: 0, mz: 1, jumpPressed: false, jumpHeld: false }, W, dt, ev);
  const z0 = p.z, y0 = p.y;
  const pts = [];
  let djDone = false;
  for (let i = 0; i < 400; i++) {
    const tsec = i * dt;
    let jp = i === 0;
    // double jump at apex of first jump
    if (double && !djDone && i > 5 && p.vy <= 0.5) { jp = true; djDone = true; }
    stepPlayer(p, { mx: 0, mz: 1, jumpPressed: jp, jumpHeld: true }, W, dt, ev);
    if (i === 0) W.colliders[0].solid = false;
    pts.push({ t: tsec, dz: p.z - z0, dy: p.y - y0, vy: p.vy });
    if (p.y < y0 - 12) break;
  }
  return pts;
}

// max horizontal (centre) distance at which we are at/above height dh while descending
export function maxReach(pts, dh) {
  let best = -1;
  for (let i = 1; i < pts.length; i++) {
    if (pts[i].dy >= dh) best = pts[i].dz;
  }
  return best;
}

if (process.argv[1] && process.argv[1].endsWith('envelope.mjs')) {
  const s = trajectory(false), d = trajectory(true);
  const apexS = Math.max(...s.map((q) => q.dy)), apexD = Math.max(...d.map((q) => q.dy));
  console.log('single apex', apexS.toFixed(2), 'double apex', apexD.toFixed(2));
  for (const dh of [-6, -4, -2, -1, 0, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5]) {
    console.log('dh', dh, 'single', maxReach(s, dh).toFixed(2), 'double', maxReach(d, dh).toFixed(2));
  }
}
