// Procedural canvas textures: riveted plates, planks, cracked plates, text plaques, glows.
import * as THREE from 'three';

function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 100000) / 100000; };
}
function canvas(w, h = w) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

function noiseFill(g, w, h, base, amp, r, count = 2600) {
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  for (let i = 0; i < count; i++) {
    const v = Math.floor(128 + (r() - 0.5) * amp);
    g.fillStyle = `rgba(${v},${v},${v},0.12)`;
    const s = 1 + r() * 3;
    g.fillRect(r() * w, r() * h, s, s);
  }
}

function toTex(c, repeat = true, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

// Light grey riveted metal plate (tinted by material colour)
export function plateTexture() {
  const S = 256, c = canvas(S), g = c.getContext('2d'), r = rng(7);
  noiseFill(g, S, S, '#d8d8d8', 120, r, 3000);
  // brushed streaks
  for (let i = 0; i < 140; i++) {
    const y = r() * S; g.strokeStyle = `rgba(255,255,255,${0.05 + r() * 0.06})`; g.lineWidth = 1;
    g.beginPath(); g.moveTo(0, y); g.lineTo(S, y + (r() - 0.5) * 6); g.stroke();
  }
  // patina blotches
  for (let i = 0; i < 18; i++) {
    const x = r() * S, y = r() * S, rad = 10 + r() * 30;
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, 'rgba(70,60,50,0.18)'); gr.addColorStop(1, 'rgba(70,60,50,0)');
    g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  // seams
  g.strokeStyle = 'rgba(40,30,20,0.85)'; g.lineWidth = 3;
  g.strokeRect(1.5, 1.5, S - 3, S - 3);
  g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 1;
  g.strokeRect(4.5, 4.5, S - 9, S - 9);
  // rivets
  const rivet = (x, y) => {
    const gr = g.createRadialGradient(x - 2, y - 2, 0.5, x, y, 6);
    gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.45, '#bdbdbd'); gr.addColorStop(1, '#3a3a3a');
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, 5.5, 0, Math.PI * 2); g.fill();
  };
  for (let i = 0; i < 8; i++) {
    const k = 14 + (i * (S - 28)) / 7;
    rivet(k, 14); rivet(k, S - 14); rivet(14, k); rivet(S - 14, k);
  }
  return toTex(c);
}

export function woodTexture() {
  const W = 256, H = 256, c = canvas(W, H), g = c.getContext('2d'), r = rng(11);
  const planks = 4, ph = H / planks;
  for (let i = 0; i < planks; i++) {
    const tone = 0.8 + r() * 0.35;
    g.fillStyle = `rgb(${Math.floor(170 * tone)},${Math.floor(120 * tone)},${Math.floor(78 * tone)})`;
    g.fillRect(0, i * ph, W, ph);
    for (let k = 0; k < 26; k++) {
      const y = i * ph + r() * ph;
      g.strokeStyle = `rgba(60,35,15,${0.12 + r() * 0.2})`; g.lineWidth = 0.6 + r() * 1.4;
      g.beginPath(); g.moveTo(0, y);
      for (let x = 0; x <= W; x += 16) g.lineTo(x, y + Math.sin(x * 0.04 + k) * 1.6);
      g.stroke();
    }
    // knot
    if (r() > 0.4) {
      const x = r() * W, y = i * ph + ph * (0.3 + r() * 0.4);
      g.strokeStyle = 'rgba(50,28,10,0.5)';
      for (let q = 1; q < 5; q++) { g.beginPath(); g.ellipse(x, y, q * 3.2, q * 1.6, 0, 0, Math.PI * 2); g.stroke(); }
    }
    g.fillStyle = 'rgba(25,14,6,0.9)'; g.fillRect(0, i * ph, W, 2.5);
    const cut = r() * W; g.fillRect(cut, i * ph, 2.5, ph);
    // nails
    g.fillStyle = 'rgba(40,40,40,0.9)';
    for (const nx of [cut + 9, cut - 9]) { g.beginPath(); g.arc((nx + W) % W, i * ph + 9, 2.2, 0, 7); g.fill(); g.beginPath(); g.arc((nx + W) % W, i * ph + ph - 9, 2.2, 0, 7); g.fill(); }
  }
  return toTex(c);
}

export function crackTexture() {
  const S = 256, c = canvas(S), g = c.getContext('2d'), r = rng(23);
  noiseFill(g, S, S, '#b9b0a2', 120, r, 2600);
  g.strokeStyle = 'rgba(30,20,10,0.95)'; g.lineWidth = 2.2;
  for (let k = 0; k < 7; k++) {
    let x = S / 2 + (r() - 0.5) * 30, y = S / 2 + (r() - 0.5) * 30;
    g.beginPath(); g.moveTo(x, y);
    const a0 = r() * Math.PI * 2;
    for (let i = 0; i < 9; i++) { x += Math.cos(a0 + (r() - 0.5) * 1.2) * 16; y += Math.sin(a0 + (r() - 0.5) * 1.2) * 16; g.lineTo(x, y); }
    g.stroke();
  }
  g.strokeStyle = 'rgba(40,30,20,0.9)'; g.lineWidth = 4; g.strokeRect(2, 2, S - 4, S - 4);
  return toTex(c);
}

export function hazardTexture() {
  const S = 128, c = canvas(S), g = c.getContext('2d');
  g.fillStyle = '#d9a630'; g.fillRect(0, 0, S, S);
  g.fillStyle = '#1d1712';
  for (let i = -S; i < S * 2; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 16, 0); g.lineTo(i + 16 - S, S); g.lineTo(i - S, S); g.fill(); }
  return toTex(c);
}

export function glowTexture() {
  const S = 128, c = canvas(S), g = c.getContext('2d');
  const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.2, 'rgba(255,255,255,0.55)');
  gr.addColorStop(0.5, 'rgba(255,255,255,0.12)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, S, S);
  return toTex(c, false);
}

export function clockFaceTexture() {
  const S = 256, c = canvas(S), g = c.getContext('2d');
  const gr = g.createRadialGradient(S / 2, S / 2, 10, S / 2, S / 2, S / 2);
  gr.addColorStop(0, '#fff6dc'); gr.addColorStop(1, '#d9c79a');
  g.fillStyle = gr; g.beginPath(); g.arc(S / 2, S / 2, S / 2, 0, 7); g.fill();
  g.strokeStyle = '#3b2a17'; g.lineWidth = 10; g.beginPath(); g.arc(S / 2, S / 2, S / 2 - 6, 0, 7); g.stroke();
  g.fillStyle = '#3b2a17';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const r1 = S / 2 - 22, r2 = i % 3 === 0 ? S / 2 - 50 : S / 2 - 36;
    g.lineWidth = i % 3 === 0 ? 9 : 5; g.strokeStyle = '#3b2a17';
    g.beginPath(); g.moveTo(S / 2 + Math.sin(a) * r1, S / 2 - Math.cos(a) * r1); g.lineTo(S / 2 + Math.sin(a) * r2, S / 2 - Math.cos(a) * r2); g.stroke();
  }
  return toTex(c, false);
}

// Plaque with engraved text
export function plaqueTexture(text) {
  const W = 512, H = 256, c = canvas(W, H), g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, H);
  gr.addColorStop(0, '#3a2414'); gr.addColorStop(1, '#22140a');
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  g.strokeStyle = '#d8ac54'; g.lineWidth = 10; g.strokeRect(8, 8, W - 16, H - 16);
  g.strokeStyle = 'rgba(255,220,150,0.35)'; g.lineWidth = 2; g.strokeRect(22, 22, W - 44, H - 44);
  for (const [x, y] of [[26, 26], [W - 26, 26], [26, H - 26], [W - 26, H - 26]]) {
    g.fillStyle = '#e8c070'; g.beginPath(); g.arc(x, y, 7, 0, 7); g.fill();
  }
  const lines = text.split('\n');
  let size = lines.length > 2 ? 40 : 46;
  const font = (sz) => `bold ${sz}px Georgia, 'Palatino Linotype', 'Book Antiqua', serif`;
  g.font = font(size);
  const widest = Math.max(...lines.map((ln) => g.measureText(ln).width));
  if (widest > W - 80) { size = Math.floor(size * (W - 80) / widest); g.font = font(size); }
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const lh = size * 1.18;
  const y0 = H / 2 - ((lines.length - 1) * lh) / 2;
  lines.forEach((ln, i) => {
    g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillText(ln, W / 2 + 2, y0 + i * lh + 2);
    g.fillStyle = '#f3d898'; g.fillText(ln, W / 2, y0 + i * lh);
  });
  return toTex(c, false);
}

export function hazeTexture() {
  const S = 256, c = canvas(S), g = c.getContext('2d'), r = rng(5);
  g.fillStyle = 'rgba(0,0,0,0)'; g.clearRect(0, 0, S, S);
  for (let i = 0; i < 90; i++) {
    const x = r() * S, y = r() * S, rad = 20 + r() * 50;
    for (const [ox, oy] of [[0, 0], [S, 0], [-S, 0], [0, S], [0, -S]]) {
      const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, rad);
      gr.addColorStop(0, `rgba(255,255,255,${0.10 + r() * 0.12})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(x + ox - rad, y + oy - rad, rad * 2, rad * 2);
    }
  }
  return toTex(c);
}
