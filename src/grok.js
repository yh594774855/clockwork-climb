// Optional "Ask Grok" hint button. The browser never sees an API key: it calls
// /api/grok-hint on the local server (server.mjs), which talks to the xAI API.
// If that endpoint is missing or has no XAI_API_KEY, the button never appears.
let level = null;
let btn = null;

export function setGrokLevel(L) {
  level = { name: L.name, subtitle: L.subtitle, signs: (L.parts || []).filter((o) => o.t === 'hint').map((o) => o.text.replace(/\n/g, ' ')) };
  if (btn) btn.title = `Ask Grok for a hint about ${L.name}`;
}

function show(text) {
  let box = document.getElementById('grok-tip');
  if (!box) {
    box = document.createElement('div');
    box.id = 'grok-tip';
    box.style.cssText = 'position:fixed;right:16px;bottom:64px;max-width:320px;padding:10px 14px;border-radius:10px;background:rgba(20,14,6,.88);color:#f3d9a0;font:14px/1.4 system-ui,sans-serif;z-index:50;pointer-events:none';
    document.body.appendChild(box);
  }
  box.textContent = text;
  clearTimeout(show.t);
  show.t = setTimeout(() => box.remove(), 9000);
}

async function ask() {
  if (!level) return show('Start a level first.');
  btn.disabled = true;
  show('Grok is studying the gears…');
  try {
    const r = await fetch('/api/grok-hint', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(level) });
    const j = await r.json();
    show(j.hint ? `Grok: ${j.hint}` : 'Grok is quiet right now.');
  } catch {
    show('Grok is unreachable.');
  }
  btn.disabled = false;
}

fetch('/api/grok-hint').then((r) => (r.ok ? r.json() : null)).then((j) => {
  if (!j || !j.enabled) return;
  btn = document.createElement('button');
  btn.textContent = 'Ask Grok';
  btn.style.cssText = 'position:fixed;right:16px;bottom:16px;padding:8px 14px;border:1px solid #c9a45c;border-radius:8px;background:#2a1d0c;color:#f3d9a0;font:600 14px system-ui,sans-serif;cursor:pointer;z-index:50';
  btn.addEventListener('click', (e) => { e.stopPropagation(); ask(); });
  document.body.appendChild(btn);
}).catch(() => {});
