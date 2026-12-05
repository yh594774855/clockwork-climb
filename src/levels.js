// Hand-built levels. Coordinates: y up, the route mostly heads toward -z.
// Platform positions `p` are the CENTRE OF THE TOP FACE.
const box = (x, y, z, w, d, h = 2, m = 'stone', extra = {}) => ({ t: 'box', p: [x, y, z], s: [w, h, d], m, ...extra });
const cyl = (x, y, z, r, h = 2, m = 'stone') => ({ t: 'cyl', p: [x, y, z], r, h, m });
const gear = (x, y, z, r, speed, extra = {}) => ({ t: 'gear', p: [x, y, z], r, speed, h: 0.5, ...extra });
const mover = (x, y, z, w, d, a, period, phase = 0, extra = {}) => ({ t: 'mover', p: [x, y, z], s: [w, 0.6, d], a, period, phase, ...extra });
const piston = (x, y, z, s, a, period, phase = 0, extra = {}) => ({ t: 'piston', p: [x, y, z], s, a, period, phase, ...extra });
const pend = (x, y, z, len, amp, period, phase, axis, w = 2.6, d = 2.6, extra = {}) => ({ t: 'pendulum', p: [x, y, z], len, amp, period, phase, axis, s: [w, 0.5, d], ...extra });
const hammer = (x, y, z, len, amp, period, phase, axis, extra = {}) => ({ t: 'hammer', p: [x, y, z], len, amp, period, phase, axis, hr: 0.9, ...extra });
const sweeper = (x, y, z, len, speed, phase = 0, extra = {}) => ({ t: 'sweeper', p: [x, y, z], len, speed, phase, ...extra });
const crumble = (x, y, z, w = 2.2, d = 2.2) => ({ t: 'crumble', p: [x, y, z], s: [w, 0.5, d] });
const plate = (id, x, y, z, w = 5, d = 4) => ({ t: 'plate', id, p: [x, y, z], s: [w, 0.6, d] });
const gate = (link, x, y, z, w, d, extra = {}) => ({ t: 'gate', link, p: [x, y, z], s: [w, 0.6, d], rise: 1.5, requiresEcho: true, ...extra });
const spring = (x, y, z, power = 19) => ({ t: 'spring', p: [x, y, z], power });
const G = (x, y, z) => ({ t: 'gearpick', p: [x, y, z] });
const cog = (x, y, z) => ({ t: 'cog', p: [x, y, z] });
const cp = (x, y, z, yaw = 0) => ({ t: 'checkpoint', p: [x, y, z], yaw });
const hint = (x, y, z, text, yaw = 0) => ({ t: 'hint', p: [x, y, z], text, yaw });
const goal = (x, y, z) => ({ t: 'goal', p: [x, y, z] });
const bg = (x, y, z, r, axis, speed, m = 'brass') => ({ t: 'bggear', p: [x, y, z], r, axis, speed, m });

// Spiral ledges around a tower
function spiral(cx, cz, radius, a0, da, y0, dy, n, w = 2.6, d = 2.4, m = 'brass') {
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = a0 + da * i;
    out.push(box(cx + Math.sin(a) * radius, y0 + dy * i, cz + Math.cos(a) * radius, w, d, 0.7, m, { yaw: a }));
  }
  return out;
}

function backdrop(cx, cz, seed = 0) {
  // big slow gears and towers far away, for parallax and silhouette
  const out = [];
  const rnd = (i) => { const x = Math.sin((i + 1) * 127.1 + seed * 311.7) * 43758.5453; return x - Math.floor(x); };
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + rnd(i) * 0.5;
    const dist = 70 + rnd(i + 10) * 45;
    const r = 9 + rnd(i + 20) * 14;
    out.push(bg(cx + Math.sin(a) * dist, -10 + rnd(i + 30) * 40, cz + Math.cos(a) * dist, r, rnd(i + 40) > 0.5 ? 'z' : 'x', (rnd(i + 50) - 0.5) * 0.25, rnd(i + 60) > 0.6 ? 'copper' : 'brass'));
  }
  return out;
}

export const LEVELS = [
  // ---------------------------------------------------------------- 1
  {
    id: 'windup', name: 'Wind-Up', subtitle: 'The workshop floor', par: [40, 60, 90],
    spawn: [0, 0, 1.5], spawnYaw: Math.PI, doubleJump: false,
    palette: 'dawn',
    parts: [
      box(0, 0, 0, 8, 8, 3, 'wood'),
      hint(-2.6, 0, -1.6, 'WASD to move\nMOUSE to look', 0),
      box(0, 0, -8, 3, 8, 3, 'wood'),
      G(0.9, 0.9, -8.5), cog(-0.8, 0.8, -7),
      hint(1.9, 0, -10.6, 'SPACE to jump\nhold it to jump higher', 0),
      box(0, 0, -15.5, 4, 4, 3, 'stone'),
      cyl(-4.2, 1.6, -15.5, 0.9, 3, 'copper'), G(-4.2, 2.6, -15.5),
      box(0, 1.5, -21, 4, 4, 3, 'stone'),
      box(3.5, 3, -25, 3, 3, 3, 'stone'),
      box(3.5, 3, -31, 5, 6, 3, 'wood'),
      cp(3.5, 3, -30),
      hint(5.6, 3, -32.6, 'Brass lanterns are\ncheckpoints', 0),
      hint(1.4, 3, -33.3, 'Ride the clockwork\nplatforms', 0),
      mover(3.5, 3, -38, 3, 3, [0, 0, -8], 6, 0),
      G(3.5, 4.4, -42),
      box(3.5, 3, -50.5, 6, 5, 3, 'wood'),
      hint(1.2, 3, -52.4, 'Missed a jump?\nHold R or RIGHT MOUSE\nto REWIND time', 0),
      hint(5.8, 3, -52.4, 'Rewind drains the gauge\nCogs and gears refill it', 0),
      cog(5.2, 3.8, -49.5), cog(1.8, 3.8, -49.5),
      mover(-1, 3, -56, 2.6, 2.6, [9, 0, 0], 4.2, 0),
      box(3.5, 3.5, -61, 4, 3, 3, 'stone'),
      cp(3.5, 3.5, -60.5),
      gear(3.5, 3.5, -67.5, 3, 0.7),
      G(5.9, 4.4, -67.5),
      box(3.5, 4, -75.5, 6, 5, 3, 'wood'),
      box(8.2, 2.6, -77, 2, 2, 1.5, 'copper'), G(8.2, 3.5, -77),
      goal(3.5, 4, -76.5),
      ...backdrop(0, -40, 1),
    ],
  },
  // ---------------------------------------------------------------- 2
  {
    id: 'gearworks', name: 'Gearworks', subtitle: 'Where the cogs never rest', par: [45, 70, 110],
    spawn: [0, 0, 1.5], spawnYaw: Math.PI, doubleJump: false,
    palette: 'noon',
    parts: [
      box(0, 0, 0, 6, 6, 3, 'wood'),
      gear(0, 0, -6.5, 2.5, 0.9),
      gear(4, 0.8, -11, 2.5, -1.1), G(4, 1.8, -13),
      cyl(0, 1.6, -19, 4.5, 3, 'stone'),
      sweeper(0, 1.6, -19, 4.3, 1.5),
      hint(4.2, 0.8, -14.5, 'Hop the sweeping arm', 0.6),
      cog(-3, 2.4, -19), G(-3.3, 2.5, -21.6),
      box(0, 2.5, -27.5, 5, 5, 3, 'wood'),
      cp(0, 2.5, -26.5),
      hint(-1.8, 2.5, -29.6, 'Cracked plates crumble...\nbut REWIND mends them', 0),
      crumble(0, 2.5, -32.5), crumble(1.6, 2.5, -35.6), crumble(-0.8, 2.5, -38.7), crumble(0.6, 2.5, -41.8),
      box(-4.5, -0.5, -37, 2.5, 2.5, 1.5, 'copper'), G(-4.5, 0.4, -37), spring(-4.5, -0.5, -37.6, 17),
      box(0, 3, -46, 5, 4, 3, 'stone'),
      cp(-1.4, 3, -45.4),
      spring(1.5, 3, -46.6, 20),
      hint(-1.6, 3, -47.2, 'Springs launch you\nskyward', 0),
      G(1.5, 9.2, -47.5),
      box(1.5, 8, -51, 4, 4, 1, 'brass'),
      gear(-2.5, 8.5, -57, 1.8, 1.4),
      cog(1.5, 8.8, -51),
      gear(1.5, 9.5, -61.5, 1.8, -1.6),
      box(-2, 10, -68, 6, 5, 3, 'wood'),
      sweeper(-2, 10, -67.7, 2.8, -2.0, 0.25),
      G(-4.4, 11, -69.8),
      goal(-2, 10, -70.2),
      ...backdrop(0, -35, 2),
    ],
  },
  // ---------------------------------------------------------------- 3
  {
    id: 'pistons', name: 'Piston Hall', subtitle: 'Mind the hammers of industry', par: [50, 75, 120],
    spawn: [0, 0, 1.5], spawnYaw: Math.PI, doubleJump: false,
    palette: 'ember',
    parts: [
      box(0, 0, 0, 6, 6, 3, 'wood'),
      { t: 'powerup', p: [0, 0.9, -1.4], kind: 'double' },
      hint(2.1, 0, -2.7, 'Grab the Twin Spring\nthen press SPACE again\nin mid-air: DOUBLE JUMP', 0),
      G(0, 3.9, -6),
      box(0, 0, -11, 4, 4, 3, 'stone'),
      box(0, 3.5, -17, 4, 4, 3, 'stone'),
      box(0, 3.5, -27, 3, 16, 3, 'stone'),
      piston(0, 8.4, -23, [3, 2.6, 2.4], [0, -2.3, 0], 2.6, 0.0, { rest: 0.42, ext: 0.06, hold: 0.18, m: 'iron' }),
      piston(0, 8.4, -27.5, [3, 2.6, 2.4], [0, -2.3, 0], 2.6, 0.33, { rest: 0.42, ext: 0.06, hold: 0.18, m: 'iron' }),
      piston(0, 8.4, -32, [3, 2.6, 2.4], [0, -2.3, 0], 2.6, 0.66, { rest: 0.42, ext: 0.06, hold: 0.18, m: 'iron' }),
      box(3.4, 4.6, -27.5, 1.6, 1.6, 1.5, 'copper'), G(3.4, 5.5, -27.5),
      hint(1.8, 3.5, -18.4, 'Time your dash\nunder the stampers', 0),
      box(0, 3.5, -38.5, 5, 5, 3, 'wood'),
      cp(0, 3.5, -37.5), cog(1.6, 4.3, -39.5),
      box(-7.6, 9, -49, 3, 15, 13, 'iron'),
      piston(-7.6, 3.5, -44.4, [3, 0.6, 2.4], [7.6, 0, 0], 3.2, 0.0, { rest: 0.15, ext: 0.12, hold: 0.45, m: 'brass' }),
      piston(-7.6, 3.5, -48.9, [3, 0.6, 2.4], [7.6, 0, 0], 3.2, 0.2, { rest: 0.15, ext: 0.12, hold: 0.45, m: 'brass' }),
      piston(-7.6, 3.5, -53.4, [3, 0.6, 2.4], [7.6, 0, 0], 3.2, 0.4, { rest: 0.15, ext: 0.12, hold: 0.45, m: 'brass' }),
      box(-4.9, 7.0, -48.9, 1.2, 2.2, 0.5, 'copper'), G(-4.9, 7.9, -48.9),
      box(0, 3.5, -59, 5, 4, 3, 'stone'),
      cp(-1.2, 3.5, -58.5),
      mover(3.5, 3, -64, 2.6, 2.6, [0, 4, 0], 4.4, 0.0),
      mover(0, 7, -68.6, 2.6, 2.6, [0, 4, 0], 4.4, 0.5),
      G(0, 12.6, -68.6),
      box(-4, 11, -73, 5, 5, 3, 'wood'),
      cp(-4, 11, -72.2),
      box(-4, 11, -82, 1.6, 10, 1.4, 'brass'),
      box(-8.8, 13, -80, 2.4, 2.2, 6, 'iron'), box(-8.8, 13, -84.2, 2.4, 2.2, 6, 'iron'),
      piston(-7.2, 12.4, -80, [1.4, 1.3, 1.6], [3.6, 0, 0], 2.2, 0.0, { rest: 0.4, ext: 0.07, hold: 0.2, m: 'iron' }),
      piston(-7.2, 12.4, -84.2, [1.4, 1.3, 1.6], [3.6, 0, 0], 2.2, 0.5, { rest: 0.4, ext: 0.07, hold: 0.2, m: 'iron' }),
      hint(-1.8, 11, -74.6, 'Pushers! Keep your\nfooting on the beam', 0),
      G(-4, 12, -86.4),
      box(-4, 11, -91, 5, 5, 3, 'wood'),
      goal(-4, 11, -92),
      ...backdrop(-2, -45, 3),
    ],
  },
  // ---------------------------------------------------------------- 4
  {
    id: 'spire', name: 'Pendulum Spire', subtitle: 'Swing with the escapement', par: [60, 90, 140],
    spawn: [0, 2, 1.5], spawnYaw: Math.PI, doubleJump: true,
    palette: 'dusk',
    parts: [
      box(0, 2, 0, 6, 6, 3, 'wood'),
      hint(2.1, 2, -2.7, 'Hammers knock you flying\nREWIND undoes the blow', 0),
      box(0, 2, -11, 3, 16, 1.2, 'brass'),
      hammer(0, 8, -7, 5.2, 1.1, 2.3, 0.0, 'x', { m: 'red' }),
      hammer(0, 8, -12, 5.2, 1.1, 2.3, 0.3, 'x', { m: 'red' }),
      hammer(0, 8, -17, 5.2, 1.1, 2.3, 0.6, 'x', { m: 'red' }),
      G(0, 2.9, -12),
      box(0, 2, -22.5, 5, 5, 3, 'stone'),
      cp(0, 2, -21.5),
      pend(0, 10.6, -31, 8, 0.62, 3.4, 0, 'z'),
      G(0, 4.6, -31),
      box(0, 3.5, -40, 4, 4, 3, 'stone'),
      cog(1.2, 4.3, -39.5),
      pend(5, 12.6, -46.2, 7, 0.68, 3.6, 0.25, 'x'),
      G(9.6, 8.3, -46.2),
      box(10, 7, -52, 4, 4, 3, 'stone'),
      cp(10, 7, -51.6),
      cyl(14.5, 22, -61, 4, 36, 'iron'),
      ...spiral(14.5, -61, 6.3, -0.55, -0.72, 8.5, 1.5, 4),
      box(14.5 + Math.sin(-0.55 - 0.72 * 4) * 6.8, 14.5, -61 + Math.cos(-0.55 - 0.72 * 4) * 6.8, 3.6, 3.6, 0.8, 'wood', { yaw: -0.55 - 0.72 * 4 }),
      cp(14.5 + Math.sin(-0.55 - 0.72 * 4) * 6.8, 14.5, -61 + Math.cos(-0.55 - 0.72 * 4) * 6.8),
      ...spiral(14.5, -61, 6.3, -0.55 - 0.72 * 5, -0.72, 16.0, 1.5, 4),
      hammer(14.5 + Math.sin(-0.55 - 0.72 * 6) * 6.3, 22.5, -61 + Math.cos(-0.55 - 0.72 * 6) * 6.3, 4.6, 1.0, 2.0, 0.1, 'z', { m: 'red' }),
      G(14.5 + Math.sin(-0.55 - 0.72 * 2) * 6.3, 12.4, -61 + Math.cos(-0.55 - 0.72 * 2) * 6.3),
      G(14.5 + Math.sin(-0.55 - 0.72 * 8) * 6.3, 21.6, -61 + Math.cos(-0.55 - 0.72 * 8) * 6.3),
      pend(8.5, 28, -54.7, 6, 0.62, 3.2, 0.0, 'x'),
      box(0.9, 22.5, -54.7, 5.6, 5, 3, 'wood'),
      goal(-0.5, 22.5, -54.7),
      ...backdrop(8, -45, 4),
    ],
  },
  // ---------------------------------------------------------------- 5
  {
    id: 'echo-gallery', name: 'Echo Gallery', subtitle: 'A second set of hands', par: [55, 80, 125],
    spawn: [0, 0, 1.5], spawnYaw: Math.PI, doubleJump: true,
    palette: 'echo',
    parts: [
      box(0, 0, 0, 6, 6, 3, 'wood'),
      hint(-2.1, 0, -2.7, 'A rewind leaves an echo\nof the path you undid', 0),
      box(0, 0, -7, 4, 4, 2.5, 'stone'),
      G(1, 1, -7),
      hint(-2.1, 0, -9.2, 'Stand on the brass plate,\nthen rewind', 0),
      plate('gallery-plate', 0, 0, -13, 5, 4),
      cp(0, 0, -12.8),
      G(1.7, 1, -13),
      hint(2.2, 0, -14.4, 'Your echo holds it.\nCross while it replays', 0),
      gate('gallery-plate', 0, 0, -23, 4, 16),
      G(0, 1, -22),
      box(0, 0, -34, 5, 5, 3, 'stone'),
      cp(0, 0, -33.5),
      box(2.5, 1.8, -41, 4, 4, 2.5, 'brass'),
      G(2.5, 2.8, -41),
      box(0, 2, -48, 6, 5, 3, 'wood'),
      cp(0, 2, -47.5),
      G(-1.7, 3, -48),
      goal(0, 2, -48.5),
      ...backdrop(0, -28, 7),
    ],
  },
  // ---------------------------------------------------------------- 6
  {
    id: 'foundry', name: 'Chrono Foundry', subtitle: 'Some machines ignore your rewind', par: [65, 95, 150],
    spawn: [0, 0, 1.5], spawnYaw: Math.PI, doubleJump: true,
    palette: 'teal',
    parts: [
      box(0, 0, 0, 6, 6, 3, 'wood'),
      hint(-2.1, 0, -2.7, 'Teal CHRONOGLASS machines\nkeep running while you\nrewind', 0),
      hint(2.1, 0, -2.7, 'Rewind about 2 seconds\nto knock brass and glass\ninto step', 0),
      cog(-1.5, 0.8, -1.5), cog(1.5, 0.8, -1.5),
      mover(0, 0, -4.5, 3, 3, [0, 0, -9], 4, 0),
      mover(0, 0, -17, 3, 3, [0, 0, -9], 4, 0, { immune: true }),
      box(0, 0, -30.5, 6, 6, 3, 'stone'),
      cp(0, 0, -29.5),
      G(3.2, 1.6, -17.5),
      cog(-1.6, 0.8, -31.5),
      hint(2.2, 0, -32.8, 'Brass and glass pistons\nnever meet... unless\nyou make them', 0),
      box(-7.6, 9, -40.5, 3, 9, 15, 'iron'),
      piston(-7.6, 0, -36.7, [3, 0.6, 2.6], [7.6, 0, 0], 3.2, 0.0, { rest: 0.05, ext: 0.1, hold: 0.4, m: 'brass' }),
      piston(-7.6, 0, -40.5, [3, 0.6, 2.6], [7.6, 0, 0], 3.2, 0.5, { rest: 0.05, ext: 0.1, hold: 0.4, immune: true }),
      piston(-7.6, 0, -44.3, [3, 0.6, 2.6], [7.6, 0, 0], 3.2, 0.0, { rest: 0.05, ext: 0.1, hold: 0.4, m: 'brass' }),
      box(0, 0, -49.5, 5, 4, 3, 'stone'),
      cp(0, 0, -49),
      box(-4.9, 3.6, -40.5, 1.2, 1.4, 0.5, 'copper'), G(-4.9, 4.5, -40.5),
      // glass hammers you cannot rewind away
      box(0, 0, -58, 3, 12, 1.2, 'brass'),
      hammer(0, 6, -55, 5.2, 1.05, 2.2, 0.0, 'x', { immune: true }),
      hammer(0, 6, -60, 5.2, 1.05, 2.2, 0.5, 'x', { immune: true }),
      G(0, 0.9, -57.5),
      box(0, 0, -66.5, 5, 5, 3, 'wood'),
      cp(0, 0, -65.5),
      cog(1.6, 0.8, -67.5), cog(-1.6, 0.8, -67.5),
      // elevator duet: brass lift then glass lift, out of step
      mover(4.2, 0, -70, 2.6, 2.6, [0, 5, 0], 4.6, 0.0),
      mover(4.2, 5.4, -74.6, 2.6, 2.6, [0, 5, 0], 4.6, 0.0, { immune: true }),
      G(6.7, 11.6, -74.6),
      box(0, 10.8, -79.5, 5, 5, 3, 'stone'),
      cp(0, 10.8, -78.5),
      gear(0, 11.3, -86, 2.6, 1.2, { immune: true }),
      gear(-4.8, 11.3, -90.5, 2.4, -1.4),
      sweeper(-4.8, 11.3, -90.5, 2.3, 2.2, 0, { armY: 0.55 }),
      G(-8.2, 12.4, -90.5),
      box(-1.5, 12, -97, 6, 5, 3, 'wood'),
      goal(-1.5, 12, -98),
      ...backdrop(0, -50, 5),
    ],
  },
  // ---------------------------------------------------------------- 7
  {
    id: 'resonance', name: 'Resonant Walkways', subtitle: 'Echoes out of step', par: [80, 115, 175],
    spawn: [0, 0, 1.5], spawnYaw: Math.PI, doubleJump: true,
    palette: 'resonance',
    parts: [
      box(0, 0, 0, 6, 6, 3, 'wood'),
      hint(-2.1, 0, -2.7, 'An echo can hold a plate\nwhile you leave it', 0),
      box(0, 0, -7, 4, 4, 2.5, 'stone'),
      G(1, 1, -7),
      plate('resonance-plate', 0, 0, -13, 5, 4),
      cp(0, 0, -12.8),
      G(1.7, 1, -13),
      hint(2.2, 0, -14.4, 'Rewind to leave your echo\non the plate', 0),
      gate('resonance-plate', 0, 0, -23, 4, 16),
      G(0, 1, -22),
      box(0, 0, -34, 5, 5, 3, 'stone'),
      cp(0, 0, -33.5),
      hint(2.2, 0, -35.8, 'Teal glass keeps moving.\nRewind brass to meet it.', 0),
      mover(0, 0, -40, 3, 3, [0, 0, -9], 4.8, 0),
      mover(0, 0, -52.5, 3, 3, [0, 0, -9], 4.8, 0, { immune: true }),
      G(1.1, 1, -57),
      box(0, 0, -64.5, 5, 5, 3, 'wood'),
      cp(0, 0, -64),
      box(-3.5, 2.5, -71, 4, 4, 2.5, 'brass'),
      box(0, 3, -78, 6, 5, 3, 'stone'),
      cp(0, 3, -77.5),
      G(1.7, 4, -78),
      goal(0, 3, -78.5),
      ...backdrop(0, -44, 8),
    ],
  },
  // ---------------------------------------------------------------- bonus
  {
    id: 'escapement', name: 'Grand Escapement', subtitle: 'Bonus: the master movement', par: [75, 110, 170], bonus: true,
    spawn: [0, 0, 1.5], spawnYaw: Math.PI, doubleJump: true,
    palette: 'night',
    parts: [
      box(0, 0, 0, 6, 6, 3, 'wood'),
      hint(2.1, 0, -2.7, 'No more lessons.\nGood luck, little automaton.', 0),
      gear(0, 0.5, -6.8, 2.2, 1.8),
      gear(-4.4, 1.5, -10.5, 1.9, -2.1),
      gear(-0.6, 2.6, -14.8, 1.9, 2.4, { immune: true }),
      crumble(3.8, 3.4, -18.5, 2.0, 2.0), crumble(1.2, 4.2, -21.8, 2.0, 2.0), crumble(-1.8, 5.0, -24.4, 2.0, 2.0),
      G(1.2, 6.2, -21.8),
      box(0, 5.2, -30, 5, 5, 3, 'stone'),
      cp(0, 5.2, -29),
      box(0, 5.2, -40, 2, 16, 1.2, 'brass'),
      hammer(0, 11.2, -35, 5.2, 1.1, 1.9, 0.0, 'x', { m: 'red' }),
      hammer(0, 11.2, -40, 5.2, 1.1, 1.9, 0.5, 'x', { immune: true }),
      hammer(0, 11.2, -45, 5.2, 1.1, 1.9, 0.25, 'x', { m: 'red' }),
      box(0, 5.2, -51, 5, 4, 3, 'stone'),
      cp(0, 5.2, -50.5),
      pend(0, 14, -58.5, 8, 0.6, 3.0, 0, 'z', 2.2, 2.2),
      pend(0, 15.5, -70.5, 8, 0.6, 3.0, 0.5, 'z', 2.2, 2.2, { immune: true }),
      G(0, 7.6, -64.4),
      box(0, 9, -79, 4, 4, 3, 'stone'),
      cp(0, 9, -78.6),
      box(0, 9, -88, 3, 12, 1.2, 'stone'),
      piston(0, 13.6, -84.6, [3, 2.6, 2.2], [0, -2.3, 0], 1.9, 0.0, { rest: 0.4, ext: 0.06, hold: 0.18, m: 'iron' }),
      piston(0, 13.6, -88.6, [3, 2.6, 2.2], [0, -2.3, 0], 1.9, 0.4, { rest: 0.4, ext: 0.06, hold: 0.18, immune: true }),
      piston(0, 13.6, -92.4, [3, 2.6, 2.2], [0, -2.3, 0], 1.9, 0.75, { rest: 0.4, ext: 0.06, hold: 0.18, m: 'iron' }),
      G(0, 10, -88.6),
      box(0, 9, -97, 4, 4, 3, 'wood'),
      spring(0, 9, -97.6, 22),
      cp(1.4, 9, -96.2),
      G(-2, 15.5, -100.5),
      cyl(0, 16, -104, 4.6, 3, 'stone'),
      sweeper(0, 16, -104, 4.4, 2.4, 0, { armY: 0.55 }),
      mover(-7.2, 16, -104, 2.4, 2.4, [-8, 4, 0], 4.2, 0, { immune: true }),
      box(-19.5, 20, -104, 4, 4, 3, 'wood'),
      G(-19.5, 21, -105.6),
      goal(-19.5, 20, -103.5),
      ...backdrop(-5, -55, 6),
    ],
  },
];
