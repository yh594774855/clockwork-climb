// Exercises the real controller against each mechanism type.
import { LEVELS } from '../src/levels.js';
import { buildWorld, updateWorld, snapWorld, updateEchoMechanisms } from '../src/sim/world.js';
import { makePlayer, stepPlayer } from '../src/sim/player.js';
import { createEcho, recordEchoPose, finishEchoRecording, stepEcho, ECHO_FADE } from '../src/sim/echo.js';
const DT = 1 / 120;
let fails = 0;
const ok = (c, msg) => { console.log(`${c ? '✓' : '✗'} ${msg}`); if (!c) fails++; };

function setup(li, x, y, z, t0 = 0) {
  const W = buildWorld(JSON.parse(JSON.stringify(LEVELS[li])));
  const S = { W, t: t0, p: makePlayer(x, y, z), ev: [] };
  snapWorld(W, t0, t0); W.time = t0;
  return S;
}
function run(S, secs, input = {}) {
  const all = [];
  for (let i = 0; i < secs / DT; i++) {
    S.t += DT; S.W.time = S.t;
    updateWorld(S.W, S.t, S.t, DT);
    S.ev.length = 0;
    stepPlayer(S.p, { mx: 0, mz: 0, jumpPressed: false, jumpHeld: false, ...input }, S.W, DT, S.ev);
    all.push(...S.ev);
  }
  return all;
}

// 1. rotating gear carries the player around
{
  const S = setup(1, 1.5, 0.02, -6.5); // gear1 at (0,0,-6.5) r 2.5
  run(S, 0.1);
  const a0 = Math.atan2(S.p.x - 0, S.p.z + 6.5);
  run(S, 2);
  const a1 = Math.atan2(S.p.x - 0, S.p.z + 6.5);
  ok(S.p.grounded && Math.abs(Math.hypot(S.p.x, S.p.z + 6.5) - 1.5) < 0.05 && Math.abs(a1 - a0) > 1, `gear carries player (rotated ${(a1 - a0).toFixed(2)} rad, r=${Math.hypot(S.p.x, S.p.z + 6.5).toFixed(2)})`);
}
// 2. pendulum platform keeps the rider
{
  const S = setup(3, 0, 2.6 + 0.02, -31); // pendulum 1 at bottom of swing at t=0
  const ev = run(S, 3.4);
  ok(S.p.grounded && S.p.groundId >= 0 && S.W.colliders[S.p.groundId].part.t === 'pendulum', `pendulum keeps rider for a full swing (y=${S.p.y.toFixed(2)})`);
}
// 3. crumble breaks, rewinding (clock back) mends it
{
  const S = setup(1, 0, 2.52, -32.5);
  const ev = run(S, 1.2);
  ok(ev.some((e) => e && e.type === 'crumble') && S.p.y < 2.0, `crumble plate breaks under the player (y=${S.p.y.toFixed(2)})`);
  const part = S.W.crumbles[0];
  const trig = part.trig;
  S.t = trig - 0.2; snapWorld(S.W, S.t, S.t + 1.4);
  ok(part.trig === null && part.col.solid, 'rewinding the brass clock mends the plate');
}
// 4. stomper crushes a player standing beneath it
{
  const S = setup(2, 0, 3.52, -23);
  const ev = run(S, 3);
  ok(ev.includes('crush'), 'stomper crushes the player underneath');
}
// 5. hammer knocks the player
{
  const S = setup(3, 0, 2.02, -7);
  const ev = run(S, 2.5);
  ok(ev.includes('hit'), 'swinging hammer knocks the player');
}
// 6. spring launches
{
  const S = setup(1, 1.5, 3.6, -46.6);
  let maxY = -1e9;
  for (let i = 0; i < 200; i++) { run(S, DT); maxY = Math.max(maxY, S.p.y); }
  ok(maxY > 3 + 6, `spring launches the player (apex ${(maxY - 3).toFixed(2)} m)`);
}
// 7. sweeper pushes
{
  const S = setup(1, 2.5, 1.62, -19);
  const x0 = S.p.x, z0 = S.p.z;
  run(S, 2.5);
  ok(Math.hypot(S.p.x - x0, S.p.z - z0) > 0.5 || !S.p.grounded, `sweeper arm shoves the player (moved ${Math.hypot(S.p.x - x0, S.p.z - z0).toFixed(2)} m)`);
}
// 8. vertical mover carries up and down
{
  const S = setup(2, 3.5, 3.02, -64);
  let maxY = -1e9, minY = 1e9;
  for (let i = 0; i < 4.4 / DT; i++) { run(S, DT); maxY = Math.max(maxY, S.p.y); minY = Math.min(minY, S.p.y); }
  ok(S.p.grounded && maxY > 6.8 && minY < 3.2, `elevator carries player ${minY.toFixed(2)}→${maxY.toFixed(2)}`);
}
// 9. coyote time and jump buffer
{
  const S = setup(0, 0, 0.02, -11.6); // walkway ends at z=-12
  run(S, 0.2);
  // walk off the edge, press jump shortly after leaving
  let left = -1;
  for (let i = 0; i < 120; i++) {
    const wasG = S.p.grounded;
    run(S, DT, { mz: -1, jumpHeld: true });
    if (wasG && !S.p.grounded && left < 0) left = i;
    if (left >= 0 && i === left + 8) { const ev = run(S, DT, { mz: -1, jumpPressed: true, jumpHeld: true }); ok(ev.includes('jump'), 'coyote time: jump ~65 ms after leaving the ledge still works'); break; }
  }
  const S2 = setup(0, 0, 1.0, -8);
  run(S2, 0.12); // falling, ~0.3 m above ground
  run(S2, DT, { jumpPressed: true, jumpHeld: true });
  const ev = run(S2, 0.2, { jumpHeld: true });
  ok(ev.includes('jump'), 'jump buffer: pressing jump just before landing jumps on touchdown');
}
// 10. variable jump height
{
  const hi = setup(0, 0, 0.02, 0), lo = setup(0, 0, 0.02, 0);
  run(hi, 0.1); run(lo, 0.1);
  run(hi, DT, { jumpPressed: true, jumpHeld: true }); run(lo, DT, { jumpPressed: true, jumpHeld: true });
  let mh = 0, ml = 0;
  for (let i = 0; i < 90; i++) { run(hi, DT, { jumpHeld: true }); run(lo, DT, { jumpHeld: i < 6 }); mh = Math.max(mh, hi.p.y); ml = Math.max(ml, lo.p.y); }
  ok(mh > 2.3 && ml < 1.4, `variable jump height (held ${mh.toFixed(2)} m, tapped ${ml.toFixed(2)} m)`);
}
// 11. double jump only with the Twin Spring
{
  const S = setup(2, 0, 0.02, 0);
  run(S, 0.1);
  run(S, DT, { jumpPressed: true, jumpHeld: true }); run(S, 0.3, { jumpHeld: true });
  let ev = run(S, DT, { jumpPressed: true, jumpHeld: true });
  ok(!ev.includes('djump'), 'no double jump before the Twin Spring');
  const S2 = setup(2, 0, 0.02, 0); S2.p.canDouble = true;
  run(S2, 0.1);
  run(S2, DT, { jumpPressed: true, jumpHeld: true }); run(S2, 0.3, { jumpHeld: true });
  ev = run(S2, DT, { jumpPressed: true, jumpHeld: true });
  ok(ev.includes('djump'), 'double jump after the Twin Spring');
}
// 12. deterministic echo playback reverses the rewind sample order once
{
  const echo = createEcho(8);
  recordEchoPose(echo, { x: 2, y: 0, z: 0, facing: 0.2, grounded: true });
  recordEchoPose(echo, { x: 1, y: 0, z: 0, facing: 0.1, grounded: true });
  recordEchoPose(echo, { x: 0, y: 0, z: 0, facing: 0, grounded: true });
  const started = finishEchoRecording(echo);
  stepEcho(echo, DT); const first = echo.x;
  stepEcho(echo, DT); const second = echo.x;
  ok(started && first === 1 && second === 2 && echo.active, `echo replays undone samples in forward order (${first}→${second})`);
  for (let i = 0; i < Math.ceil(ECHO_FADE / DT); i++) stepEcho(echo, DT);
  ok(!echo.active && echo.alpha === 0, 'echo fades after one playback');
}
// 13. player or echo occupancy holds a linked bridge gate open
{
  const levelIndex = LEVELS.findIndex((level) => level.id === 'echo-gallery');
  const S = setup(levelIndex, 0, 0, -13);
  const plate = S.W.plates[0], gate = S.W.gates[0];
  S.p.grounded = true;
  updateEchoMechanisms(S.W, S.p, null, DT);
  for (let i = 0; i < 24; i++) updateEchoMechanisms(S.W, S.p, null, DT);
  const playerHeld = plate.active && gate.active && gate.col.solid && Math.abs(gate.col.cy + gate.col.hy - gate.p[1]) < 0.01;
  ok(playerHeld, 'player presses the brass plate and raises its linked bridge');

  S.p.x = 20;
  const echo = { active: true, grounded: true, x: plate.part.p[0], y: plate.part.p[1], z: plate.part.p[2] };
  updateEchoMechanisms(S.W, S.p, echo, DT);
  ok(plate.active && gate.active, 'echo alone holds the plate and gate while the player leaves');
  echo.active = false;
  for (let i = 0; i < 24; i++) updateEchoMechanisms(S.W, S.p, echo, DT);
  ok(!plate.active && !gate.active && !gate.col.solid, 'gate retracts after both actors leave the plate');
}
console.log(fails ? `\n${fails} FAILED` : '\nALL MECHANICS OK');
process.exit(fails ? 1 : 0);
