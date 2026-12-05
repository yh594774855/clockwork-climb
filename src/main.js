// Boot loader. Kept tiny and dependency-light so that whatever happens to the game itself
// (no WebGL, a driver that refuses a context, a script error), the page still talks to
// OpenGame and the player sees a clear message instead of dead buttons.
import './style.css';
import { og } from '@opengamehq/sdk';

let booted = false;
let fatalShown = false;

// Start the SDK handshake straight away. Never awaited here: nothing on screen waits for it.
try { const p = og.init(); if (p && p.catch) p.catch(() => {}); } catch { /* outside OpenGame */ }

export function showFatal(kind, detail) {
  if (fatalShown) return;
  fatalShown = true;
  try {
    for (const s of document.querySelectorAll('#ui .screen')) s.classList.add('hidden');
    const hud = document.getElementById('hud'); if (hud) hud.classList.add('hidden');
    const box = document.getElementById('fatal');
    const title = document.getElementById('fatal-title');
    const body = document.getElementById('fatal-body');
    if (kind === 'webgl') {
      title.textContent = '3D graphics are switched off';
      body.innerHTML = 'Clockwork Climb draws its clock tower with <b>WebGL&nbsp;2</b>, and this browser could not start it.' +
        '<br><br>Usually this means hardware acceleration is turned off. Turn it on in your browser settings ' +
        '(Chrome / Edge: <i>Settings → System → Use graphics acceleration</i>), restart the browser, and reload. ' +
        'Any recent Chrome, Edge, Firefox or Safari on an ordinary laptop runs it.';
    } else {
      title.textContent = 'The clockwork jammed';
      body.innerHTML = 'Something went wrong while starting the game. Reloading usually fixes it.' +
        (detail ? `<small>${String(detail).replace(/[<>&]/g, '')}</small>` : '');
    }
    box.classList.remove('hidden');
    const btn = document.getElementById('fatal-reload');
    btn.onclick = () => { try { location.reload(); } catch { /* ignore */ } };
    let top = false; try { top = window.top === window; } catch { /* cross-origin */ }
    if (top) setTimeout(() => { try { btn.focus({ preventScroll: true }); } catch { /* ignore */ } }, 30);
  } catch { /* nothing more we can do */ }
  // Let the OpenGame page lift its loading cover so the message above is what the player sees.
  Promise.race([Promise.resolve().then(() => og.init()), new Promise((r) => setTimeout(r, 4500))])
    .catch(() => {})
    .then(() => { try { og.ready(); } catch { /* ignore */ } });
}

function hasWebGL2() {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2', { failIfMajorPerformanceCaveat: false });
    if (!gl) return false;
    try { const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext(); } catch { /* ignore */ }
    return true;
  } catch { return false; }
}

// An error before the game finished booting means the player is looking at a menu with no game
// behind it: say so instead of leaving buttons that do nothing.
addEventListener('error', (e) => { if (!booted) showFatal('error', e && e.message); });
addEventListener('unhandledrejection', (e) => { if (!booted) showFatal('error', e && e.reason && (e.reason.message || e.reason)); });

if (!hasWebGL2()) {
  showFatal('webgl');
} else {
  import('./game.js')
    .then((m) => { booted = true; if (m && m.onFatal) m.onFatal(showFatal); })
    .catch((err) => {
      const msg = String((err && err.message) || err || '');
      showFatal(/webgl|context/i.test(msg) ? 'webgl' : 'error', msg);
    });
}
