// DOM menus and HUD.
const $ = (id) => document.getElementById(id);
const SCREENS = ['title', 'levels', 'settings', 'howto', 'pause', 'complete'];
const STATE_TO_SCREEN = { title: 'title', levels: 'levels', settings: 'settings', howto: 'howto', paused: 'pause', complete: 'complete' };

// Inside the OpenGame page we live in a cross-origin frame, where focusing before the player has
// touched the game is refused (and logged as an error). Only move focus once they have.
function canFocus() {
  try {
    if (window.top === window) return true;
  } catch { /* cross-origin parent */ }
  try { return !!(navigator.userActivation && navigator.userActivation.hasBeenActive); } catch { return false; }
}

export function fmtTime(t) {
  if (t === undefined || t === null) return '—';
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}

function gearPath(r, teeth, inner) {
  let d = '';
  for (let i = 0; i < teeth; i++) {
    const a0 = (i / teeth) * Math.PI * 2, da = (Math.PI * 2) / teeth;
    const pts = [[inner, a0], [inner, a0 + da * 0.2], [r, a0 + da * 0.32], [r, a0 + da * 0.6], [inner, a0 + da * 0.72]];
    pts.forEach(([rad, a], j) => { d += `${i === 0 && j === 0 ? 'M' : 'L'}${(Math.cos(a) * rad).toFixed(2)} ${(Math.sin(a) * rad).toFixed(2)} `; });
  }
  return d + 'Z';
}

export const ui = {
  ctx: null,
  stack: [],
  toastTimer: 0,
  init(ctx) {
    this.ctx = ctx;
    // logo gear
    $('logo-gear-shape').innerHTML = `<path d="${gearPath(48, 18, 42)}" fill="#c48a34" stroke="#4a2c0c" stroke-width="1.5"/><circle r="30" fill="none" stroke="#4a2c0c" stroke-width="7"/><circle r="30" fill="none" stroke="#e8b960" stroke-width="3"/>` +
      Array.from({ length: 6 }, (_, i) => `<rect x="-3" y="-30" width="6" height="22" fill="#a8702a" stroke="#4a2c0c" stroke-width="1" transform="rotate(${i * 60})"/>`).join('') + '<circle r="9" fill="#e8b960" stroke="#4a2c0c" stroke-width="2"/>';
    // gauge ticks
    let ticks = '';
    for (let i = 0; i <= 8; i++) {
      const a = Math.PI - (i / 8) * Math.PI;
      const x1 = 100 + Math.cos(a) * 66, y1 = 105 - Math.sin(a) * 66, x2 = 100 + Math.cos(a) * (i % 2 ? 60 : 56), y2 = 105 - Math.sin(a) * (i % 2 ? 60 : 56);
      ticks += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="#f6d48a"/>`;
    }
    $('gauge-ticks').innerHTML = ticks;
    // buttons
    document.querySelectorAll('#ui [data-act]').forEach((b) => b.addEventListener('click', () => ctx.onAct(b.dataset.act)));
    $('hud-mute').addEventListener('click', (e) => { e.stopPropagation(); ctx.onMute(); });
    $('hud-pause').addEventListener('click', (e) => { e.stopPropagation(); ctx.onPause(); });
    // keyboard navigation inside menus
    addEventListener('keydown', (e) => {
      if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) return;
      const scr = SCREENS.map((s) => $(s)).find((el) => !el.classList.contains('hidden'));
      if (!scr) return;
      const btns = [...scr.querySelectorAll('button:not([disabled]), .card:not(.locked)')].filter((b) => b.offsetParent);
      if (!btns.length) return;
      e.preventDefault();
      const i = btns.indexOf(document.activeElement);
      const dir = e.code === 'ArrowUp' || e.code === 'ArrowLeft' ? -1 : 1;
      btns[(i + dir + btns.length) % btns.length].focus();
    });
    // settings
    const s = ctx.save.settings;
    const bindRange = (id, key) => { const el = $(id); el.value = s[key]; el.addEventListener('input', () => ctx.onSetting(key, parseFloat(el.value))); };
    bindRange('set-master', 'master'); bindRange('set-music', 'music'); bindRange('set-sfx', 'sfx'); bindRange('set-sens', 'sens');
    $('set-invert').checked = !!s.invert; $('set-invert').addEventListener('change', () => ctx.onSetting('invert', $('set-invert').checked));
    $('set-ghost').checked = s.ghost !== false; $('set-ghost').addEventListener('change', () => ctx.onSetting('ghost', $('set-ghost').checked));
    $('set-fps').checked = !!s.fps; $('set-fps').addEventListener('change', () => ctx.onSetting('fps', $('set-fps').checked));
    const segs = [...document.querySelectorAll('#set-quality button')];
    const markQ = () => segs.forEach((b) => b.classList.toggle('on', b.dataset.q === s.quality));
    segs.forEach((b) => b.addEventListener('click', () => { ctx.onSetting('quality', b.dataset.q); markQ(); }));
    markQ();
  },
  setQualityNote(t) { const el = $('qual-note'); if (el) el.textContent = t; },
  loading(show) { $('loading').classList.toggle('hidden', !show); },
  push(from, to) { this.stack.push(from); },
  pop() { return this.stack.pop(); },
  clearStack() { this.stack = []; },
  back() { this.ctx.onAct('back'); },
  act(a) { this.ctx.onAct(a); },
  show(state) {
    const target = state ? STATE_TO_SCREEN[state] : null;
    for (const s of SCREENS) $(s).classList.toggle('hidden', s !== target);
    if (target === 'levels') this.buildLevels();
    if (target) {
      const first = $(target).querySelector('button.primary, .card:not(.locked), button');
      if (first && canFocus()) setTimeout(() => { try { first.focus({ preventScroll: true }); } catch { /* ignore */ } }, 30);
    } else if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  },
  buildLevels() {
    const { save, LEVELS, roman } = this.ctx;
    const grid = $('level-grid');
    grid.innerHTML = '';
    LEVELS.forEach((L, i) => {
      const locked = i > save.unlocked;
      const b = document.createElement('button');
      b.className = 'card' + (locked ? ' locked' : '') + (L.bonus ? ' bonus' : '');
      const got = new Set(save.gears[L.id] || []);
      const nG = L.parts.filter((p) => p.t === 'gearpick').length;
      const medal = save.medals[L.id] || 0;
      const unwound = save.unwound[L.id] === true;
      b.innerHTML = `<div class="num">${L.bonus ? '★' : roman(i + 1)}</div><div class="name">${L.name}</div><div class="sub">${L.subtitle}</div>
        <div class="meta"><span class="gearrow">${Array.from({ length: nG }, (_, k) => `<span class="${got.has(k) ? 'on' : ''}"></span>`).join('')}</span><span>${fmtTime(save.best[L.id])}</span><span class="unwound-chip ${unwound ? 'on' : ''}" title="Finish without rewinding">${unwound ? 'Unwound' : '—'}</span></div>
        ${locked ? `<div class="lock">${L.bonus ? `Finish ${roman(i)} to unlock` : 'Locked'}</div>` : medal ? `<div class="medalchip ${['', 'medal-bronze', 'medal-silver', 'medal-gold'][medal]}" title="${['', 'Bronze', 'Silver', 'Gold'][medal]}"></div>` : ''}`;
      if (!locked) b.addEventListener('click', () => this.ctx.onAct('start', i));
      grid.appendChild(b);
    });
  },
  showResults(r, L, idx) {
    $('complete-title').textContent = `${L.name} complete`;
    $('res-time').textContent = fmtTime(r.time);
    $('res-best').innerHTML = fmtTime(r.best) + (r.newBest ? '<span class="newbest">NEW BEST</span>' : '');
    $('res-gears').textContent = `${r.gears} / ${r.total}`;
    $('res-rewinds').textContent = r.rewinds;
    $('res-deaths').textContent = r.deaths;
    $('res-unwound').textContent = r.unwound ? 'Earned' : '—';
    $('res-pars').textContent = `Gold ${fmtTime(r.par[0])} · Silver ${fmtTime(r.par[1])} · Bronze ${fmtTime(r.par[2])}`;
    const m = $('medal');
    m.className = 'medal ' + (['none', 'medal-bronze', 'medal-silver', 'medal-gold'][r.medal]);
    m.textContent = ['Wound', 'Bronze', 'Silver', 'Gold'][r.medal];
    if (r.medal === 0) m.innerHTML = 'Beat<br>' + fmtTime(r.par[2]);
    const bonusIndex = this.ctx.LEVELS.findIndex((level) => level.bonus);
    $('btn-next').textContent = r.hasNext ? (idx === bonusIndex - 1 ? 'Bonus Movement' : 'Next Movement') : 'Level Select';
    // restart the pop animation
    m.style.animation = 'none'; void m.offsetWidth; m.style.animation = '';
  },
  toast(title, sub, secs = 2) {
    const el = $('toast');
    el.innerHTML = `${title}${sub ? `<small>${sub}</small>` : ''}`;
    el.classList.remove('hidden');
    el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => el.classList.add('hidden'), secs * 1000);
  },
  gaugeFlash() { const g = $('gauge'); g.classList.add('low'); setTimeout(() => g.classList.remove('low'), 600); },
  fps(v, q) { const el = $('fps'); if (v === null) { el.classList.toggle('hidden', !this.ctx.save.settings.fps); return; } el.classList.remove('hidden'); el.textContent = `${v} fps · ${q}`; },
  hud: {
    _t: '', _g: -1,
    visible(v) { $('hud').classList.toggle('hidden', !v); },
    level(i, L) { $('hud-level').textContent = `${L.bonus ? '★' : ui.ctx.roman(i + 1)} · ${L.name}`; },
    timer(t) { const s = fmtTime(t); if (s !== this._t) { this._t = s; $('hud-timer').textContent = s; } },
    best(b) { $('hud-best').textContent = b !== undefined ? `Best ${fmtTime(b)}` : ''; },
    gears(n, total, pop) { $('hud-gears').textContent = `${n} / ${total}`; if (pop) { const el = document.querySelector('.hud-gears'); el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); } },
    deaths(n) { $('hud-deaths').textContent = n ? `Falls ${n}` : ''; },
    gauge(f, rewinding) {
      const v = Math.round(f * 1000) / 10;
      if (v === this._g) return; this._g = v;
      $('gauge-fill').setAttribute('stroke-dashoffset', String(100 - v));
      $('gauge-needle').setAttribute('transform', `rotate(${(-90 + 180 * f).toFixed(1)} 100 105)`);
      $('gauge').classList.toggle('low', f < 0.2 && !rewinding);
    },
    hint(text) { const el = $('hintbox'); if (text) { el.textContent = text; el.classList.remove('hidden'); } else el.classList.add('hidden'); },
    prompt(text) { const el = $('prompt'); if (text) { if (el.textContent !== text) el.textContent = text; el.classList.remove('hidden'); } else el.classList.add('hidden'); },
    lockmsg(v) { $('lockmsg').classList.toggle('hidden', !v); },
    muted(m) { $('hud-mute').classList.toggle('off', m); },
  },
};
