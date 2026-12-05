import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { og } from '@opengamehq/sdk';
import { LEVELS } from './levels.js';
import { buildWorld, updateWorld, snapWorld, updateEchoMechanisms } from './sim/world.js';
import { makePlayer, stepPlayer, copyPlayer, P } from './sim/player.js';
import { createEcho, beginEchoRecording, recordEchoPose, finishEchoRecording, stepEcho, clearEcho } from './sim/echo.js';
import { LevelView } from './gfx/levelview.js';
import { setBump } from './gfx/materials.js';
import { setGrokLevel } from './grok.js';
import { Character } from './gfx/character.js';
import { Particles, Dust, GhostTrail } from './gfx/fx.js';
import { Stage } from './gfx/stage.js';
import { Audio } from './audio.js';
import { ui } from './ui.js';

const DT = 1 / 120;
const METER_MAX = 4;
const HISTORY = Math.round(METER_MAX / DT);
const ECHO_OPTIONS = { rewinding: false, dazed: false };
let params;
try { params = new URLSearchParams(location.search); } catch { params = new URLSearchParams(); }
// Test hooks exist only in the 'testing' build (vite build --mode testing); the shipped build drops them.
const DEBUG = import.meta.env.MODE === 'testing';
let fatalFn = null;
export function onFatal(fn) { fatalFn = fn; }

// ------------------------------------------------------------------ save
const SAVE_KEY = 'clockwork-climb-v1';
const LEGACY_LEVEL_ORDER = ['windup', 'gearworks', 'pistons', 'spire', 'foundry', 'escapement'];
const defaults = { unlocked: 0, unlockedId: 'windup', best: {}, gears: {}, medals: {}, unwound: {}, settings: { master: 0.8, music: 0.55, sfx: 0.9, sens: 1, invert: false, quality: 'auto', fps: false, ghost: true }, last: 0, lastId: 'windup' };
const clampNumber = (value, fallback, min, max) => Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
function loadSave() {
  let stored;
  try { stored = JSON.parse(localStorage.getItem(SAVE_KEY)); } catch { /* storage blocked */ }
  if (!isRecord(stored)) return structuredClone(defaults);

  const s = { ...defaults, ...stored };
  const legacyUnlocked = Math.floor(clampNumber(stored.unlocked, defaults.unlocked, 0, LEGACY_LEVEL_ORDER.length - 1));
  const legacyLast = Math.floor(clampNumber(stored.last, defaults.last, 0, LEGACY_LEVEL_ORDER.length - 1));
  const unlockedId = typeof stored.unlockedId === 'string' ? stored.unlockedId : LEGACY_LEVEL_ORDER[legacyUnlocked];
  const lastId = typeof stored.lastId === 'string' ? stored.lastId : LEGACY_LEVEL_ORDER[legacyLast];
  const unlockedIndex = LEVELS.findIndex((level) => level.id === unlockedId);
  const lastIndex = LEVELS.findIndex((level) => level.id === lastId);
  s.unlocked = unlockedIndex >= 0 ? unlockedIndex : 0;
  s.unlockedId = LEVELS[s.unlocked].id;
  s.last = lastIndex >= 0 ? lastIndex : 0;
  s.lastId = LEVELS[s.last].id;
  s.best = {};
  s.gears = {};
  s.medals = {};
  s.unwound = {};
  for (const level of LEVELS) {
    const time = stored.best?.[level.id];
    if (Number.isFinite(time) && time >= 0) s.best[level.id] = time;
    const gearCount = level.parts.filter((part) => part.t === 'gearpick').length;
    const gears = stored.gears?.[level.id];
    s.gears[level.id] = Array.isArray(gears) ? [...new Set(gears.filter((index) => Number.isInteger(index) && index >= 0 && index < gearCount))] : [];
    const medal = stored.medals?.[level.id];
    s.medals[level.id] = Number.isInteger(medal) ? Math.max(0, Math.min(3, medal)) : 0;
    s.unwound[level.id] = stored.unwound?.[level.id] === true;
  }

  const settings = isRecord(stored.settings) ? stored.settings : {};
  s.settings = {
    master: clampNumber(settings.master, defaults.settings.master, 0, 1),
    music: clampNumber(settings.music, defaults.settings.music, 0, 1),
    sfx: clampNumber(settings.sfx, defaults.settings.sfx, 0, 1),
    sens: clampNumber(settings.sens, defaults.settings.sens, 0.2, 3),
    invert: settings.invert === true,
    quality: ['auto', 'low', 'medium', 'high'].includes(settings.quality) ? settings.quality : defaults.settings.quality,
    fps: settings.fps === true,
    ghost: settings.ghost !== false,
  };
  return s;
}
const save = loadSave();
function persist() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { /* ignore */ } }
const GHOST_STEP = 0.05;
const MAX_GHOST_VALUES = Math.round(4 * 60 * 60 / GHOST_STEP);
function loadGhost(id) {
  try {
    const g = JSON.parse(localStorage.getItem('clockwork-climb-ghost-' + id));
    if (!Array.isArray(g) || !g.length || g.length > MAX_GHOST_VALUES || g.length % 4 !== 0) return null;
    return g.every(Number.isFinite) ? g : null;
  } catch { return null; }
}
function storeGhost(id, samples) { try { localStorage.setItem('clockwork-climb-ghost-' + id, JSON.stringify(samples)); } catch { /* ignore */ } }

// ------------------------------------------------------------------ renderer
const canvas = document.getElementById('c');
function makeRenderer() {
  // Some drivers refuse a context with antialiasing or the high-performance hint: step down before giving up.
  const tries = [
    { antialias: true, powerPreference: 'high-performance', stencil: false },
    { antialias: false, powerPreference: 'default', stencil: false },
    { antialias: false, stencil: false, failIfMajorPerformanceCaveat: false },
  ];
  let last = null;
  for (const opt of tries) {
    try { return new THREE.WebGLRenderer({ canvas, ...opt }); } catch (e) { last = e; }
  }
  throw new Error('WebGL context could not be created' + (last ? `: ${last.message}` : ''));
}
const renderer = makeRenderer();
// A GPU reset (driver update, sleep, too many tabs) loses the context: pause, wait for it to come back.
let contextLost = false;
canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  contextLost = true;
  try { if (G.state === 'playing') pauseGame(); } catch { /* ignore */ }
  try { ui.toast('Graphics reset', 'Restoring the clockwork…', 3); } catch { /* ignore */ }
}, false);
canvas.addEventListener('webglcontextrestored', () => { contextLost = false; try { rebuildShadows(); } catch { /* ignore */ } }, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 1200);
const stage = new Stage(renderer, scene);
const particles = new Particles(800);
const dust = new Dust(320);
const ghost = new GhostTrail(90);
scene.add(particles.points, dust.points, ghost.points);
const hero = new Character();
scene.add(hero.root);
// blob shadow: always on, it is the main depth cue for landing jumps
const blobTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(0,0,0,0.75)'); gr.addColorStop(0.6, 'rgba(0,0,0,0.35)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); return t; })();
const blob = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
blob.rotation.x = -Math.PI / 2; blob.renderOrder = 2;
scene.add(blob);
// ghost of your best run
const ghostHero = new Character(true);
scene.add(ghostHero.root);
ghostHero.root.visible = false;
const echoHero = new Character(true, { color: 0xc6a05d, opacity: 0.38, additive: false, scanlines: true });
scene.add(echoHero.root);
echoHero.root.visible = false;
const audio = new Audio();

let composer = null, bloomPass = null;
function ensureComposer() {
  if (composer) return;
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  bloomPass = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.42, 0.5, 0.86);
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());
}

// detect software rendering for the automatic quality choice
let softwareGL = false;
try {
  const gl = renderer.getContext();
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const name = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '';
  softwareGL = /swiftshader|llvmpipe|software|basic render/i.test(name);
} catch { /* ignore */ }

let quality = 'high';
let autoQuality = save.settings.quality === 'auto';
function pickQuality() {
  const forced = DEBUG ? params.get('q') : null;
  if (forced && ['low', 'medium', 'high'].includes(forced)) return forced;
  if (save.settings.quality !== 'auto') return save.settings.quality;
  return softwareGL ? 'low' : 'high';
}
function applyQuality(q, rebuild = true) {
  quality = q;
  const dpr = window.devicePixelRatio || 1;
  const pr = q === 'low' ? Math.min(dpr, 1) : q === 'medium' ? Math.min(dpr, 1) : Math.min(dpr, 1.25);
  renderer.setPixelRatio(DEBUG && params.has('pr') ? parseFloat(params.get('pr')) : pr);
  renderer.shadowMap.enabled = q !== 'low';
  renderer.shadowMap.type = THREE.PCFShadowMap;
  stage.sun.castShadow = q !== 'low';
  const ms = q === 'high' ? 2048 : 1024;
  if (stage.sun.shadow.mapSize.x !== ms) { stage.sun.shadow.mapSize.set(ms, ms); if (stage.sun.shadow.map) { stage.sun.shadow.map.dispose(); stage.sun.shadow.map = null; } }
  dust.points.visible = q !== 'low';
  setBump(q === 'high');
  if (q === 'high') ensureComposer();
  resize();
  ui.setQualityNote(autoQuality ? `Auto: ${q}` : '');
}

function applyViewOffset() {
  const w = innerWidth, h = innerHeight;
  if (G.titleMode && G.state === 'title') camera.setViewOffset(w, h, -w * 0.17, 0, w, h); else camera.clearViewOffset();
}
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
  camera.aspect = w / h;
  applyViewOffset();
  camera.updateProjectionMatrix();
  if (composer) { composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h); bloomPass.resolution.set(w / 2, h / 2); }
  const ph = h * renderer.getPixelRatio();
  particles.setScale(ph); dust.setScale(ph); ghost.setScale(ph);
}
addEventListener('resize', resize);

// ------------------------------------------------------------------ rewind history ring
class Ring {
  constructor(n) { this.n = n; this.buf = Array.from({ length: n }, () => ({ p: makePlayer(0, 0, 0), t: 0 })); this.head = 0; this.count = 0; }
  push(p, t) { const e = this.buf[this.head]; copyPlayer(p, e.p); e.t = t; this.head = (this.head + 1) % this.n; this.count = Math.min(this.n, this.count + 1); }
  pop() { if (!this.count) return null; this.head = (this.head - 1 + this.n) % this.n; this.count--; return this.buf[this.head]; }
  get(k) { return this.buf[(this.head - this.count + k + this.n * 2) % this.n]; } // 0 = oldest
  clear() { this.count = 0; }
}

// ------------------------------------------------------------------ game state
const G = {
  state: 'title', levelIndex: 0, level: null, W: null, view: null, player: null,
  t: 0, tf: 0, timer: 0, timerOn: false, meter: METER_MAX, history: new Ring(HISTORY), echo: createEcho(HISTORY),
  rewinding: false, rewindBlocked: false, rewinds: 0, deaths: 0, collected: new Set(), checkpoint: null, fallT: 0,
  complete: false, completeT: 0, dead: 0, events: [], realTime: 0,
  camYaw: 0, camPitch: 0.32, camDist: 6.5, camTarget: new THREE.Vector3(), shake: 0, fovKick: 0,
  canDouble: false, lastHint: null, toastT: 0, stepPhase: 0, newBest: false,
};
if (DEBUG) window.__cc = { G, renderer, scene, camera, hero, echoHero, audio, LEVELS, loadLevel: (i) => loadLevel(i), startLevel: (i) => startLevel(i), input: null };


function loadLevel(i, opts = {}) {
  i = Number.isInteger(i) ? Math.max(0, Math.min(LEVELS.length - 1, i)) : 0;
  if (G.view) { G.view.dispose(); G.view = null; }
  G.levelIndex = i;
  const L = JSON.parse(JSON.stringify(LEVELS[i]));
  G.level = L;
  setGrokLevel(L);
  G.W = buildWorld(L);
  G.view = new LevelView(L, G.W, quality);
  scene.add(G.view.root);
  stage.apply(L.palette, G.W.minY);
  G.t = 0; G.tf = 0;
  snapWorld(G.W, 0, 0);
  G.W.time = 0;
  G.canDouble = !!L.doubleJump;
  G.player = makePlayer(L.spawn[0], L.spawn[1], L.spawn[2], L.spawnYaw ?? Math.PI);
  G.player.canDouble = G.canDouble;
  G.checkpoint = null;
  G.history.clear();
  clearEcho(G.echo);
  G.rewindBlocked = false;
  G.meter = METER_MAX;
  G.timer = 0; G.timerOn = false;
  G.rewinds = 0; G.deaths = 0; G.fallT = 0; G.dead = 0;
  G.rewinding = false; G._emptyWarned = false; G.completeT = 0; G.newBest = false;
  G.collected = new Set();
  G.complete = false;
  G.camYaw = (L.spawnYaw ?? Math.PI) + Math.PI; G.camPitch = 0.32;
  G.camTarget.set(L.spawn[0], L.spawn[1] + 1.35, L.spawn[2]);
  G.lastHint = null;
  ui.hud.hint(null);
  G.ghostRec = []; G.ghostNext = 0;
  G.ghost = opts.forTitle ? null : loadGhost(L.id);
  for (const part of L.parts) if (part.t === 'piston') part.prevF = 0;
  hero.root.visible = !opts.forTitle;
  echoHero.root.visible = false;
  hero._landed = 0; hero._jumped = false;
  keys.clear(); jumpLatch = false; rmb = false; lmbDrag = false;
  G.titleMode = !!opts.forTitle;
  // title orbit centre
  const pts = [L.spawn, ...G.W.checkpoints.map((c) => [c.x, c.y, c.z]), G.W.goal ? [G.W.goal.x, G.W.goal.y, G.W.goal.z] : L.spawn];
  G.orbit = pts.reduce((a, p) => [a[0] + p[0] / pts.length, a[1] + p[1] / pts.length, a[2] + p[2] / pts.length], [0, 0, 0]);
  ui.hud.level(i, L);
  ui.hud.gears(0, G.W.pickups.length);
  ui.hud.best(save.best[L.id]);
  ui.hud.deaths(0);
}

let levelBuildToken = 0;
function startLevel(i) {
  const token = ++levelBuildToken;
  ui.clearStack();
  requestLock();
  ui.loading(true);
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (token !== levelBuildToken) return;
    try {
      loadLevel(i);
      save.last = G.levelIndex; save.lastId = G.level.id; persist();
      setState('playing');
      ui.loading(false);
      audio.startMusic(G.levelIndex);
      const firstTime = G.levelIndex === 0 && save.best[G.level.id] === undefined;
      ui.toast(`${roman(G.levelIndex + 1)} · ${G.level.name}`, firstTime ? 'Missed a jump? Hold R to rewind time' : G.level.subtitle, firstTime ? 4 : 2.6);
      try { og.track('level_start', { level: G.level.id }); } catch { /* ignore */ }
    } catch (err) {
      ui.loading(false);
      if (fatalFn) fatalFn('error', err && err.message);
      else throw err;
    }
  }));
}

const roman = (n) => ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'][n - 1] || String(n);
export { roman };

function setState(s) {
  G.state = s;
  applyViewOffset();
  ui.show(s === 'playing' ? null : s);
  ui.hud.visible(s === 'playing' || s === 'paused');
  if (s !== 'playing') { audio.setRewind(false); G.rewinding = false; document.body.classList.remove('rewinding'); }
  if (s === 'title') { hero.root.visible = false; audio.startMusic(5); }
}

// ------------------------------------------------------------------ input
const keys = new Set();
let jumpLatch = false, rmb = false, lmbDrag = false, locked = false, suppressUnlockPause = false;
const isDown = (...codes) => codes.some((c) => keys.has(c));
addEventListener('keydown', (e) => {
  audio.init();
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code) && G.state === 'playing') e.preventDefault();
  if (!e.repeat && e.code === 'Space') jumpLatch = true;
  keys.add(e.code);
  if (e.repeat) return;
  if (e.code === 'KeyM') toggleMute();
  if (e.code === 'KeyF' && G.state === 'playing') toggleFullscreen();
  if (e.code === 'Escape' || e.code === 'KeyP') {
    if (G.state === 'playing') pauseGame();
    else if (G.state === 'paused') resumeGame();
    else if (['levels', 'settings', 'howto'].includes(G.state)) ui.back();
  }
  if (G.state === 'title' && (e.code === 'Enter' || e.code === 'Space') && document.activeElement === document.body) { e.preventDefault(); ui.act('play'); }
  if (G.state === 'complete' && e.code === 'Enter' && document.activeElement === document.body) ui.act('next');
  if (DEBUG && e.code === 'KeyK' && G.state === 'playing') completeLevel();
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); jumpLatch = false; rmb = false; lmbDrag = false; if (G.state === 'playing') pauseGame(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && G.state === 'playing') pauseGame(); });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('contextmenu', (e) => { if (G.state === 'playing') e.preventDefault(); });
canvas.addEventListener('mousedown', (e) => {
  audio.init();
  if (G.state === 'title' && e.button === 0) { ui.act('play'); return; }
  if (G.state !== 'playing') return;
  if (e.button === 2) rmb = true;
  if (e.button === 0) { if (!locked) { requestLock(); lmbDrag = true; } }
});
addEventListener('mouseup', (e) => { if (e.button === 2) rmb = false; if (e.button === 0) lmbDrag = false; });
addEventListener('mousemove', (e) => {
  if (G.state !== 'playing') return;
  if (!locked && !lmbDrag) return;
  G.lastMouseT = G.realTime;
  const s = 0.0024 * save.settings.sens;
  G.camYaw -= e.movementX * s;
  G.camPitch += e.movementY * s * (save.settings.invert ? -1 : 1);
  G.camPitch = Math.max(-0.45, Math.min(1.25, G.camPitch));
});
function requestLock() {
  try {
    const r = canvas.requestPointerLock && canvas.requestPointerLock();
    if (r && r.catch) r.catch(() => {});
  } catch { /* not allowed here */ }
}
document.addEventListener('pointerlockchange', () => {
  locked = document.pointerLockElement === canvas;
  ui.hud.lockmsg(!locked && G.state === 'playing');
  if (!locked && G.state === 'playing' && !suppressUnlockPause) pauseGame();
  suppressUnlockPause = false;
});
function exitLock() { if (document.pointerLockElement) { suppressUnlockPause = true; document.exitPointerLock(); } }

function toggleMute() {
  audio.init();
  audio.setMuted(!audio.muted);
  ui.hud.muted(audio.muted);
}
function toggleFullscreen() {
  try {
    if (og.fullscreen && og.env && og.env.embedded) { og.fullscreen.request(); return; }
  } catch { /* ignore */ }
  try { if (!document.fullscreenElement) document.documentElement.requestFullscreen?.(); else document.exitFullscreen?.(); } catch { /* ignore */ }
}

function pauseGame() {
  if (G.state !== 'playing') return;
  setState('paused');
  exitLock();
  keys.clear(); jumpLatch = false; rmb = false; lmbDrag = false; acc = 0;
}
function resumeGame() {
  setState('playing');
  requestLock();
}

// ------------------------------------------------------------------ simulation
function camBasis() {
  return { fx: -Math.sin(G.camYaw), fz: -Math.cos(G.camYaw), rx: Math.cos(G.camYaw), rz: -Math.sin(G.camYaw) };
}

function readInput() {
  const f = (isDown('KeyW', 'ArrowUp') ? 1 : 0) - (isDown('KeyS', 'ArrowDown') ? 1 : 0);
  const r = (isDown('KeyD', 'ArrowRight') ? 1 : 0) - (isDown('KeyA', 'ArrowLeft') ? 1 : 0);
  const b = camBasis();
  let mx = b.fx * f + b.rx * r, mz = b.fz * f + b.rz * r;
  const l = Math.hypot(mx, mz);
  if (l > 1) { mx /= l; mz /= l; }
  const inp = { mx, mz, jumpPressed: jumpLatch, jumpHeld: isDown('Space'), rewind: isDown('KeyR') || rmb };
  if (DEBUG && window.__cc && window.__cc.input) Object.assign(inp, window.__cc.input);
  return inp;
}

function respawn() {
  const L = G.level;
  const cp = G.checkpoint;
  const pos = cp ? [cp.x, cp.y, cp.z] : L.spawn;
  const yaw = (L.spawnYaw ?? Math.PI) + (cp ? cp.yaw : 0);
  G.player = makePlayer(pos[0], pos[1] + 0.02, pos[2], yaw);
  G.player.canDouble = G.canDouble;
  G.history.clear();
  clearEcho(G.echo);
  updateEchoMechanisms(G.W, G.player, G.echo, 0);
  G.meter = METER_MAX;
  G.fallT = 0; G.dead = 0;
  G.camYaw = yaw + Math.PI;
  G.camTarget.set(pos[0], pos[1] + 1.35, pos[2]);
  // crumbled plates come back after a fall
  for (const c of G.W.crumbles) c.trig = null;
  audio.play('respawn');
  particles.burst(pos[0], pos[1] + 0.8, pos[2], 30, { speed: 4, life: 0.7, color: [1, 0.85, 0.5], size: 0.25 });
  flash(false);
}

function die(kind) {
  if (G.dead > 0 || G.complete) return;
  G.deaths++;
  ui.hud.deaths(G.deaths);
  G.dead = 0.75;
  audio.play('death');
  const p = G.player;
  particles.burst(p.x, p.y + 0.8, p.z, 40, { speed: 6, life: 0.9, color: [1, 0.7, 0.3], size: 0.3, g: 6 });
  G.shake = 0.5;
  if (kind === 'crush') ui.toast('Crushed!', 'Rewind before the stamp lands', 1.4);
}

function fixedStep(inp) {
  if (G.complete) { jumpLatch = false; return; }
  const W = G.W;
  const p = G.player;
  // rewind
  const wantRewind = inp.rewind && !G.complete && G.dead <= 0;
  if (!inp.rewind) G.rewindBlocked = false;
  if (wantRewind && (G.meter <= 0.01 || G.history.count === 0)) {
    if (!G._emptyWarned) { audio.play('empty'); G._emptyWarned = true; ui.gaugeFlash(); }
  }
  if (!inp.rewind) G._emptyWarned = false;
  const canRewind = wantRewind && !G.rewindBlocked && G.meter > 0.01 && G.history.count > 0;
  if (wantRewind && !canRewind) G.rewindBlocked = true;
  if (canRewind !== G.rewinding) {
    G.rewinding = canRewind;
    audio.setRewind(canRewind);
    document.body.classList.toggle('rewinding', canRewind);
    if (canRewind) { G.rewinds++; beginEchoRecording(G.echo); }
    else {
      finishEchoRecording(G.echo);
      G.camTarget.set(p.x, p.y + 1.35, p.z);
    }
  }
  G.tf += DT;
  if (G.rewinding) {
    let snap = null;
    for (let k = 0; k < 2 && G.history.count > 0 && G.meter > 0; k++) {
      snap = G.history.pop();
      recordEchoPose(G.echo, snap.p);
      G.meter = Math.max(0, G.meter - DT);
    }
    if (snap) { copyPlayer(snap.p, p); G.t = snap.t; }
    W.time = G.t;
    snapWorld(W, G.t, G.tf);
    if (Math.random() < 0.5) particles.emit({ x: p.x + (Math.random() - 0.5) * 0.8, y: p.y + Math.random() * 1.4, z: p.z + (Math.random() - 0.5) * 0.8, vy: 0.5, life: 0.5, size: 0.18, color: [1, 0.8, 0.45] });
    if (G.fallT > 0 && p.y > W.killY) G.fallT = 0;
  } else if (G.dead <= 0) {
    G.t += DT;
    W.time = G.t;
    updateWorld(W, G.t, G.tf, DT);
    const ev = G.events; ev.length = 0;
    const wasGrounded = p.grounded;
    stepPlayer(p, inp, W, DT, ev);
    G.history.push(p, G.t);
    for (const e of ev) handleEvent(e, wasGrounded);
  } else {
    // dead: world keeps ticking
    G.t += DT; W.time = G.t; updateWorld(W, G.t, G.tf, DT);
  }
  if (!G.rewinding) stepEcho(G.echo, DT);
  updateEchoMechanisms(W, p, G.echo, DT);
  if (W.plateActivated) {
    const plate = W.activatedPlate;
    if (plate) {
      audio.play('plate');
      particles.ring(plate.part.p[0], plate.part.p[1] + 0.08, plate.part.p[2], 8, { speed: 1.8, color: [1, 0.72, 0.3], size: 0.2, life: 0.4 });
    }
  }
  jumpLatch = false;
  if (G.timerOn && !G.complete) {
    G.timer += DT;
    if (G.timer >= G.ghostNext) {
      G.ghostNext += GHOST_STEP;
      if (G.ghostRec.length < MAX_GHOST_VALUES) G.ghostRec.push(+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2), +p.facing.toFixed(2));
    }
  }
  if (!G.timerOn && (Math.abs(inp.mx) + Math.abs(inp.mz) > 0.1 || inp.jumpPressed)) G.timerOn = true;

  // death timers
  if (G.dead > 0) { G.dead -= DT; if (G.dead <= 0) respawn(); return; }
  // falling out of the world: a short grace window to rewind
  if (p.y < W.killY && !G.rewinding) {
    G.fallT += DT;
    const grace = G.meter > 0.2 && G.history.count > 10 ? 1.4 : 0.35;
    if (G.fallT > grace) die('fall');
  }
  triggers();
  pistonsAudio();
}

function handleEvent(e, wasGrounded) {
  const p = G.player;
  if (e === 'jump') { audio.play('jump'); hero._jumped = true; particles.ring(p.x, p.y + 0.05, p.z, 10, { speed: 2.5, color: [0.9, 0.8, 0.65], size: 0.25, life: 0.35 }); }
  else if (e === 'djump') { audio.play('djump'); hero._jumped = true; particles.ring(p.x, p.y + 0.2, p.z, 16, { speed: 3.5, vy: -1, color: [0.5, 1, 0.95], size: 0.25, life: 0.45 }); }
  else if (e === 'crush') die('crush');
  else if (e === 'hit') { audio.play('hit'); G.shake = 0.45; particles.burst(p.x, p.y + 1, p.z, 24, { speed: 7, color: [1, 0.6, 0.3], size: 0.22, life: 0.5, g: 10 }); ui.toast('Clang!', 'Hold R to undo that', 1.2); }
  else if (e === 'bonk') audio.play('bonk');
  else if (e && e.type === 'land') {
    if (e.speed > 4) {
      audio.play('land', { speed: e.speed });
      hero._landed = e.speed;
      particles.ring(p.x, p.y + 0.05, p.z, Math.min(18, 6 + Math.floor(e.speed)), { speed: 1.5 + e.speed * 0.12, color: [0.85, 0.75, 0.6], size: 0.28, life: 0.4 });
      if (e.speed > 20) G.shake = Math.max(G.shake, 0.15);
    }
  } else if (e && e.type === 'spring') {
    audio.play('spring'); e.part.boing = G.realTime; hero._jumped = true;
    particles.ring(p.x, p.y, p.z, 14, { speed: 4, color: [1, 0.9, 0.5], size: 0.3, life: 0.4 });
  } else if (e && e.type === 'crumble') audio.play('crumble');
}

function triggers() {
  const W = G.W, p = G.player;
  const cy = p.y + 0.8;
  // golden gears
  for (const pk of W.pickups) {
    if (pk.taken) continue;
    const dy = Math.max(p.y + P.R, Math.min(p.y + P.H - P.R, pk.y)) - pk.y;
    if ((p.x - pk.x) ** 2 + dy * dy + (p.z - pk.z) ** 2 < 1.0) {
      pk.taken = true; G.collected.add(pk.idx);
      G.meter = METER_MAX;
      audio.play('gear');
      particles.burst(pk.x, pk.y, pk.z, 36, { speed: 5, color: [1, 0.85, 0.35], size: 0.3, life: 0.8 });
      ui.hud.gears(G.collected.size, W.pickups.length, true);
      if (G.collected.size === W.pickups.length) ui.toast('All golden gears!', 'This movement is fully wound', 2);
    }
  }
  for (const ck of W.cogs) {
    if (ck.respawnAt >= 0) { if (G.realTime > ck.respawnAt) ck.respawnAt = -1; continue; }
    if ((p.x - ck.x) ** 2 + (cy - ck.y) ** 2 + (p.z - ck.z) ** 2 < 1.1) {
      ck.respawnAt = G.realTime + 10;
      G.meter = Math.min(METER_MAX, G.meter + 1.25);
      audio.play('cog');
      particles.burst(ck.x, ck.y, ck.z, 14, { speed: 3, color: [0.5, 0.9, 1], size: 0.22, life: 0.5 });
    }
  }
  for (const pw of W.powerups) {
    if (pw.taken) continue;
    if ((p.x - pw.x) ** 2 + (cy - pw.y) ** 2 + (p.z - pw.z) ** 2 < 1.4) {
      pw.taken = true;
      G.canDouble = true; p.canDouble = true; p.airJumps = 1;
      audio.play('power');
      particles.burst(pw.x, pw.y, pw.z, 50, { speed: 6, color: [0.4, 1, 0.95], size: 0.3, life: 1 });
      ui.toast('Twin Spring!', 'Press SPACE again in mid-air to double jump', 3.4);
    }
  }
  for (const cp of W.checkpoints) {
    if (cp.active) continue;
    if ((p.x - cp.x) ** 2 + (p.z - cp.z) ** 2 < 2.6 && Math.abs(p.y - cp.y) < 1.6) {
      for (const o of W.checkpoints) o.active = false;
      cp.active = true; G.checkpoint = cp;
      G.meter = METER_MAX;
      audio.play('checkpoint');
      particles.burst(cp.x + 0.5, cp.y + 1.6, cp.z, 26, { speed: 3, color: [1, 0.75, 0.3], size: 0.25, life: 0.8 });
      ui.toast('Checkpoint', 'Rewind gauge refilled', 1.4);
    }
  }
  const gl = W.goal;
  if (gl && !G.complete && (p.x - gl.x) ** 2 + (p.z - gl.z) ** 2 < 2.2 && p.y > gl.y - 0.5 && p.y < gl.y + 3) completeLevel();
  // hints
  let near = null, nd = 20;
  for (const h of W.hints) { const d = (p.x - h.x) ** 2 + (p.z - h.z) ** 2; if (d < nd && Math.abs(p.y - h.y) < 3) { nd = d; near = h; } }
  if (near !== G.lastHint) { G.lastHint = near; ui.hud.hint(near ? near.text : null); }
}

function pistonsAudio() {
  const p = G.player;
  for (const part of G.level.parts) {
    if (part.t !== 'piston') continue;
    if (part.f > 0.98 && (part.prevF ?? 0) <= 0.98 && !G.rewinding) {
      const c = part.col;
      const d = Math.hypot(c.cx - p.x, c.cy - p.y, c.cz - p.z);
      if (d < 16) {
        audio.play('slam', { vol: Math.max(0.1, 1 - d / 16) });
        if (part.a[1] < 0) for (let i = 0; i < 8; i++) particles.emit({ x: c.cx + (Math.random() - 0.5) * part.s[0], y: c.cy - part.s[1] / 2, z: c.cz + (Math.random() - 0.5) * part.s[2], vx: (Math.random() - 0.5) * 3, vy: 1 + Math.random(), vz: (Math.random() - 0.5) * 3, life: 0.6, size: 0.5, color: [0.85, 0.82, 0.78], drag: 2 });
        if (d < 6) G.shake = Math.max(G.shake, 0.12);
      }
    }
    part.prevF = part.f;
  }
}

function completeLevel() {
  if (G.complete) return;
  G.complete = true; G.completeT = 0;
  audio.setRewind(false); G.rewinding = false; document.body.classList.remove('rewinding');
  audio.play('complete');
  const L = G.level, id = L.id;
  const time = G.timer;
  const prev = save.best[id];
  G.newBest = prev === undefined || time < prev;
  if (G.newBest) { save.best[id] = time; storeGhost(id, G.ghostRec); }
  const got = new Set([...(save.gears[id] || []), ...G.collected]);
  save.gears[id] = [...got];
  if (G.rewinds === 0) save.unwound[id] = true;
  const medal = time <= L.par[0] ? 3 : time <= L.par[1] ? 2 : time <= L.par[2] ? 1 : 0;
  save.medals[id] = Math.max(save.medals[id] || 0, medal);
  save.unlocked = Math.max(save.unlocked, Math.min(LEVELS.length - 1, G.levelIndex + 1));
  save.unlockedId = LEVELS[save.unlocked].id;
  persist();
  G.result = { time, best: save.best[id], newBest: G.newBest, gears: G.collected.size, total: G.W.pickups.length, rewinds: G.rewinds, deaths: G.deaths, medal, par: L.par, unwound: G.rewinds === 0, hasNext: G.levelIndex < LEVELS.length - 1 };
  const gl = G.W.goal;
  ui.toast('Mainspring restored', `${G.collected.size} / ${G.W.pickups.length} golden gears`, 1.8);
  particles.ring(gl.x, gl.y + 1.7, gl.z, 32, { speed: 7, vy: 2, life: 0.8, color: [1, 0.85, 0.4], size: 0.32, drag: 2 });
  for (let i = 0; i < 80; i++) particles.emit({ x: gl.x, y: gl.y + 1.5, z: gl.z, vx: (Math.random() - 0.5) * 8, vy: 4 + Math.random() * 8, vz: (Math.random() - 0.5) * 8, g: 9, life: 1.6, size: 0.3, color: Math.random() > 0.5 ? [1, 0.85, 0.4] : [1, 0.6, 0.25], drag: 0.4 });
  try { og.track('level_complete', { level: id, duration_ms: Math.round(time * 1000), result: 'completed' }); } catch { /* ignore */ }
  exitLock();
}

const ghostP = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, facing: 0, grounded: true };
function updateGhost(dt) {
  const g = G.ghost;
  const show = g && save.settings.ghost && !G.titleMode && G.timerOn && (G.state === 'playing' || G.state === 'paused');
  const n = g ? g.length / 4 : 0;
  const f = G.timer / GHOST_STEP;
  if (!show || f >= n - 1) { ghostHero.root.visible = false; return; }
  const i = Math.floor(f), k = f - i;
  const a = i * 4, b = Math.min(n - 1, i + 1) * 4;
  const nx = g[a] + (g[b] - g[a]) * k, ny = g[a + 1] + (g[b + 1] - g[a + 1]) * k, nz = g[a + 2] + (g[b + 2] - g[a + 2]) * k;
  ghostP.vx = (g[b] - g[a]) / GHOST_STEP; ghostP.vz = (g[b + 2] - g[a + 2]) / GHOST_STEP; ghostP.vy = (g[b + 1] - g[a + 1]) / GHOST_STEP;
  ghostP.grounded = Math.abs(ghostP.vy) < 0.5;
  ghostP.x = nx; ghostP.y = ny; ghostP.z = nz;
  let df = g[b + 3] - g[a + 3]; df = Math.atan2(Math.sin(df), Math.cos(df));
  ghostP.facing = g[a + 3] + df * k;
  ghostHero.root.visible = true;
  ghostHero.update(ghostP, dt, { rewinding: false });
}

function updateBlob() {
  const p = G.player, W = G.W;
  if (!p || G.titleMode || G.dead > 0) { blob.visible = false; return; }
  let top = -Infinity;
  for (const c of W.colliders) {
    if (!c.solid) continue;
    const t = c.cy + c.hy;
    if (t > p.y + 0.05 || t <= top) continue;
    const dx = p.x - c.cx, dz = p.z - c.cz;
    let inside;
    if (c.type === 'cyl') inside = dx * dx + dz * dz < c.r * c.r;
    else { const co = Math.cos(c.yaw), si = Math.sin(c.yaw); inside = Math.abs(dx * co - dz * si) < c.hx && Math.abs(dx * si + dz * co) < c.hz; }
    if (inside) top = t;
  }
  if (top === -Infinity || p.y - top > 30) { blob.visible = false; return; }
  const h = p.y - top;
  blob.visible = true;
  blob.position.set(p.x, top + 0.015, p.z);
  const sc = Math.max(0.35, 1.15 - h * 0.07);
  blob.scale.set(sc, sc, 1);
  blob.material.opacity = Math.max(0.25, 1 - h * 0.05);
}

// ------------------------------------------------------------------ camera
const ray = { ox: 0, oy: 0, oz: 0, dx: 0, dy: 0, dz: 0 };
const rayInterval = { min: 0, max: 0 };
function clipRaySlab(origin, direction, half) {
  if (Math.abs(direction) < 1e-8) return Math.abs(origin) <= half;
  let t1 = (-half - origin) / direction, t2 = (half - origin) / direction;
  if (t1 > t2) { const swap = t1; t1 = t2; t2 = swap; }
  rayInterval.min = Math.max(rayInterval.min, t1);
  rayInterval.max = Math.min(rayInterval.max, t2);
  return rayInterval.min <= rayInterval.max;
}
function rayCollider(c, maxT) {
  const ox = ray.ox - c.cx, oy = ray.oy - c.cy, oz = ray.oz - c.cz;
  rayInterval.min = 0; rayInterval.max = maxT;
  if (!clipRaySlab(oy, ray.dy, c.hy)) return Infinity;
  if (c.type === 'cyl') {
    const a = ray.dx * ray.dx + ray.dz * ray.dz;
    const b = 2 * (ox * ray.dx + oz * ray.dz), cc = ox * ox + oz * oz - c.r * c.r;
    if (a < 1e-8) return cc <= 0 ? rayInterval.min : Infinity;
    const disc = b * b - 4 * a * cc; if (disc < 0) return Infinity;
    const sq = Math.sqrt(disc);
    const t1 = (-b - sq) / (2 * a), t2 = (-b + sq) / (2 * a);
    rayInterval.min = Math.max(rayInterval.min, t1);
    rayInterval.max = Math.min(rayInterval.max, t2);
    return rayInterval.min <= rayInterval.max ? rayInterval.min : Infinity;
  }
  const co = Math.cos(c.yaw), si = Math.sin(c.yaw);
  const lx = ox * co - oz * si, lz = ox * si + oz * co;
  const ldx = ray.dx * co - ray.dz * si, ldz = ray.dx * si + ray.dz * co;
  if (!clipRaySlab(lx, ldx, c.hx) || !clipRaySlab(lz, ldz, c.hz)) return Infinity;
  return rayInterval.min;
}

const camPos = new THREE.Vector3();
function updateCamera(dt) {
  const p = G.player;
  if (G.titleMode) {
    const o = G.orbit;
    const a = G.realTime * 0.045 + 0.6;
    camera.position.set(o[0] + Math.sin(a) * 46, o[1] + 15, o[2] + Math.cos(a) * 46);
    camera.lookAt(o[0], o[1] - 2, o[2]);
    camPos.copy(camera.position);
    return;
  }
  // keyboard camera
  if (G.state === 'playing') {
    if (isDown('KeyQ')) G.camYaw += dt * 2.2;
    if (isDown('KeyE')) G.camYaw -= dt * 2.2;
  }
  // gentle auto-follow when the mouse is idle and we run away from the camera
  const sp = Math.hypot(p.vx, p.vz);
  if (G.state === 'playing' && !G.complete && !G.rewinding && sp > 3 && G.realTime - (G.lastMouseT || 0) > 1.4) {
    const want = Math.atan2(-p.vx, -p.vz);
    const d = Math.atan2(Math.sin(want - G.camYaw), Math.cos(want - G.camYaw));
    if (Math.abs(d) < 2.2) G.camYaw += d * Math.min(1, dt * 1.1 * Math.min(1, sp / 7));
  }
  const falling = p.y < G.W.killY + 2 && !G.rewinding;
  const horizontalSpeed = Math.hypot(p.vx, p.vz);
  const lead = G.rewinding ? 0 : Math.min(1.25, horizontalSpeed * 0.16);
  const tx = p.x + (horizontalSpeed > 0.1 ? p.vx / horizontalSpeed * lead : 0);
  const ty = p.y + 1.35;
  const tz = p.z + (horizontalSpeed > 0.1 ? p.vz / horizontalSpeed * lead : 0);
  const kH = 1 - Math.exp(-dt * 14), kV = 1 - Math.exp(-dt * (p.grounded ? 9 : 5));
  G.camTarget.x += (tx - G.camTarget.x) * kH;
  G.camTarget.z += (tz - G.camTarget.z) * kH;
  if (!falling) G.camTarget.y += (ty - G.camTarget.y) * kV;
  if (G.complete) G.camYaw += dt * 0.5;
  const pitch = G.camPitch;
  const dx = Math.sin(G.camYaw) * Math.cos(pitch), dy = Math.sin(pitch), dz = Math.cos(G.camYaw) * Math.cos(pitch);
  const want = G.complete ? 8 : 5.9 + Math.max(0, pitch - 0.6) * 2;
  ray.ox = G.camTarget.x; ray.oy = G.camTarget.y; ray.oz = G.camTarget.z; ray.dx = dx; ray.dy = dy; ray.dz = dz;
  let hit = want;
  for (const c of G.W.colliders) {
    if (!c.solid) continue;
    if (Math.abs(c.cx - ray.ox) > 30 || Math.abs(c.cz - ray.oz) > 30) continue;
    const t = rayCollider(c, want);
    if (t < hit) hit = t;
  }
  const target = Math.max(1.2, hit - 0.3);
  if (target < G.camDist) G.camDist = target; else G.camDist += (target - G.camDist) * (1 - Math.exp(-dt * 3));
  camera.position.set(G.camTarget.x + dx * G.camDist, G.camTarget.y + dy * G.camDist, G.camTarget.z + dz * G.camDist);
  if (G.shake > 0) {
    const s = G.shake * G.shake * 0.6;
    camera.position.x += (Math.random() - 0.5) * s; camera.position.y += (Math.random() - 0.5) * s; camera.position.z += (Math.random() - 0.5) * s;
    G.shake = Math.max(0, G.shake - dt * 1.6);
  }
  // Keep the fall view aimed at the safe follow target above the platform.
  // Aiming below it points through the floor while the player drops and exposes platform undersides.
  camera.lookAt(G.camTarget.x, G.camTarget.y, G.camTarget.z);
  const fovT = G.rewinding ? 68 : 60;
  if (Math.abs(camera.fov - fovT) > 0.05) { camera.fov += (fovT - camera.fov) * (1 - Math.exp(-dt * 8)); camera.updateProjectionMatrix(); }
  camPos.copy(camera.position);
}

function flash(dark) {
  const f = document.getElementById('flash');
  f.classList.toggle('dark', !!dark);
  f.classList.add('on');
  requestAnimationFrame(() => requestAnimationFrame(() => f.classList.remove('on')));
}

// ------------------------------------------------------------------ main loop
let last = performance.now(), acc = 0, firstFrame = false, ogInited = false, readySent = false;
const frameTimes = [];
let qualityCheckT = 0, qualityHeadroom = 0, fpsAcc = 0, fpsN = 0, fpsShowT = 0;
function maybeReady() { if (firstFrame && ogInited && !readySent) { readySent = true; try { og.ready(); } catch { /* ignore */ } } }

// Auto quality measures sustained frame time and uses separate thresholds to avoid oscillation.
let qualityState = '';
function autoQualityTick(dt) {
  if (!autoQuality || (DEBUG && params.get('q'))) return;
  const measuring = G.state === 'playing' || G.state === 'title';
  if (!measuring || document.hidden || G.state !== qualityState || dt >= 0.1) {
    // Ignore level loads, tab switches, and hidden-page time when sampling performance.
    if (G.state !== qualityState) qualityState = G.state;
    frameTimes.length = 0; qualityCheckT = 0; qualityHeadroom = 0;
    return;
  }
  frameTimes.push(dt); qualityCheckT += dt;
  if (qualityCheckT < 3) return;
  frameTimes.sort((a, b) => a - b);
  const med = frameTimes[Math.floor(frameTimes.length / 2)];
  frameTimes.length = 0; qualityCheckT = 0;
  if (med > 1 / 50 && quality !== 'low') {
    qualityHeadroom = 0;
    const nq = quality === 'high' ? 'medium' : 'low';
    applyQuality(nq, false);
    rebuildShadows();
    if (G.state === 'playing') ui.toast('', `Graphics set to ${nq} for smoother play`, 2);
  } else if (med < 1 / 75 && quality !== 'high') {
    qualityHeadroom += 3;
    if (qualityHeadroom >= 9) {
      const nq = quality === 'low' ? 'medium' : 'high';
      qualityHeadroom = 0;
      applyQuality(nq, false);
      rebuildShadows();
      if (G.state === 'playing') ui.toast('', `Graphics set to ${nq}`, 2);
    }
  } else {
    qualityHeadroom = 0;
  }
}

let frameErrors = 0;
function frame(now) {
  requestAnimationFrame(frame);
  try {
    frameBody(now);
    frameErrors = 0;
  } catch (err) {
    frameErrors++;
    if (frameErrors === 1) console.warn('Clockwork Climb frame error', err);
    if (frameErrors > 90 && fatalFn) fatalFn('error', err && err.message);
  }
}
function frameBody(now) {
  let dt = (now - last) / 1000; last = now;
  if (dt > 0.1) dt = 0.1;
  if (G.state === 'playing' || G.titleMode) G.realTime += dt;
  const W = G.W;
  if (G.state === 'playing') {
    acc += dt;
    const inp = readInput();
    let n = 0;
    while (acc >= DT && n < 12) { fixedStep(inp); inp.jumpPressed = false; acc -= DT; n++; }
    if (n === 12) acc = 0;
    if (G.complete) {
      G.completeT += dt;
      if (G.completeT > 1.6 && G.state === 'playing') { setState('complete'); ui.showResults(G.result, G.level, G.levelIndex); }
    }
  } else if (W && G.titleMode) {
    // The title's clockwork keeps turning. Paused levels keep their simulation clocks still.
    G.t += dt; G.tf += dt; W.time = G.t;
    updateWorld(W, G.t, G.tf, dt);
  }
  autoQualityTick(dt);
  // visuals
  if (W) {
    G.view.sync(G.t, G.tf, G.realTime);
    const p = G.player;
    if (G.titleMode) hero.root.visible = false;
    else {
      hero.root.visible = G.dead <= 0;
      hero.update(p, dt, { rewinding: G.rewinding, landed: !!hero._landed, landSpeed: hero._landed || 0, jumped: !!hero._jumped, dazed: p.dazed > 0 });
      hero._landed = 0; hero._jumped = false;
      // footsteps
      if (p.grounded && Math.hypot(p.vx, p.vz) > 2 && G.state === 'playing' && !G.rewinding) {
        const ph = Math.floor(hero.walk * 1.6 / Math.PI);
        if (ph !== G.stepPhase) { G.stepPhase = ph; audio.play('step'); }
      }
    }
    if (G.echo.active && !G.titleMode) {
      echoHero.root.visible = true;
      const echoDistance = Math.hypot(G.echo.x - p.x, G.echo.y - p.y, G.echo.z - p.z);
      const separation = Math.max(0, Math.min(1, (echoDistance - 0.45) / 0.8));
      echoHero.setOpacity(G.echo.alpha * separation);
      echoHero.update(G.echo, dt, ECHO_OPTIONS);
    } else echoHero.root.visible = false;
    updateBlob();
    updateGhost(dt);
    updateCamera(dt);
    const focus = G.titleMode ? new THREE.Vector3(...G.orbit) : hero.root.position;
    stage.update(G.realTime, focus, camPos);
    dust.update(G.realTime, camPos);
    ghost.update(G.history, G.rewinding, G.realTime);
    particles.update(dt);
    // HUD
    if (G.state === 'playing' || G.state === 'paused') {
      ui.hud.timer(G.timer);
      ui.hud.gauge(G.meter / METER_MAX, G.rewinding);
      ui.hud.prompt(p.y < W.killY && !G.rewinding && G.dead <= 0 ? (G.meter > 0.2 ? 'Hold R to rewind!' : '') : '');
    }
  }
  if (contextLost) { /* wait for the browser to give the context back */ } else if (DEBUG && params.has('norender')) { /* profiling */ } else if (quality === 'high' && composer) composer.render(); else renderer.render(scene, camera);
  if (!firstFrame) { firstFrame = true; maybeReady(); }
  if (save.settings.fps) { fpsAcc += dt; fpsN++; fpsShowT += dt; if (fpsShowT > 0.5) { ui.fps(Math.round(fpsN / fpsAcc), quality); fpsAcc = 0; fpsN = 0; fpsShowT = 0; } }
}

function rebuildShadows() {
  if (!G.view) return;
  const sh = quality !== 'low';
  G.view.root.traverse((o) => { if (o.isMesh && o.userData.shadow !== false) { o.castShadow = sh; o.receiveShadow = sh; } });
  hero.root.traverse((o) => { if (o.isMesh) o.castShadow = sh; });
  scene.traverse((o) => { if (o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach((m) => { m.needsUpdate = true; }); } });
}

// ------------------------------------------------------------------ UI wiring
ui.init({
  save, LEVELS, roman,
  onAct(act, arg) {
    audio.init(); audio.play('ui');
    switch (act) {
      case 'play': startLevel(Math.min(save.unlocked, LEVELS.length - 1)); break;
      case 'start': startLevel(arg); break;
      case 'levels': ui.push(G.state, 'levels'); setState('levels'); break;
      case 'settings': ui.push(G.state, 'settings'); setState('settings'); break;
      case 'howto': ui.push(G.state, 'howto'); setState('howto'); break;
      case 'back': { const prev = ui.pop() || 'title'; if (prev === 'title' && !G.titleMode) toTitle(); else setState(prev); break; }
      case 'resume': resumeGame(); break;
      case 'checkpoint': setState('playing'); respawn(); requestLock(); break;
      case 'restart': startLevel(G.levelIndex); break;
      case 'next': if (G.levelIndex < LEVELS.length - 1) startLevel(G.levelIndex + 1); else { ui.push('title', 'levels'); setState('levels'); } break;
      case 'title': toTitle(); break;
      default: break;
    }
  },
  onSetting(key, value) {
    save.settings[key] = value; persist();
    if (key === 'master' || key === 'music' || key === 'sfx') { audio.vol[key] = value; audio.applyVolumes(); }
    if (key === 'quality') { autoQuality = value === 'auto'; applyQuality(pickQuality(), false); rebuildShadows(); }
    if (key === 'fps') ui.fps(null);
  },
  onMute: toggleMute,
  onPause: () => (G.state === 'playing' ? pauseGame() : G.state === 'paused' ? resumeGame() : null),
});

function toTitle() {
  levelBuildToken++;
  ui.loading(false);
  exitLock();
  ui.clearStack();
  loadLevel(Math.min(save.last || 0, LEVELS.length - 1), { forTitle: true });
  setState('title');
}

// ------------------------------------------------------------------ boot
audio.vol.master = save.settings.master; audio.vol.music = save.settings.music; audio.vol.sfx = save.settings.sfx;
applyQuality(pickQuality(), false);
loadLevel(Math.min(save.last || 0, LEVELS.length - 1), { forTitle: true });
setState('title');
requestAnimationFrame((t) => { last = t; frame(t); });
document.body.classList.add('booted');

// OpenGame SDK: optional, never blocks the game
(async () => {
  try {
    await Promise.race([og.init(), new Promise((r) => setTimeout(r, 4500))]);
    try { og.onPause((paused) => { if (paused && G.state === 'playing') pauseGame(); }); } catch { /* ignore */ }
    try { og.audio.onHostMute((m) => { audio.hostMuted = m; audio.applyVolumes(); }); } catch { /* ignore */ }
  } catch { /* offline or outside OpenGame */ }
  ogInited = true;
  maybeReady();
})();
