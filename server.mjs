// Serves dist/ and adds POST /api/grok-hint, which asks Grok for a one-line hint.
// Env: XAI_API_KEY (required for the button), XAI_BASE_URL (default https://api.x.ai/v1),
//      XAI_MODEL (default grok-4), PORT (default 8080). Run `npm run build` first.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const KEY = process.env.XAI_API_KEY || '';
const BASE = (process.env.XAI_BASE_URL || 'https://api.x.ai/v1').replace(/\/$/, '');
const MODEL = process.env.XAI_MODEL || 'grok-4';
const ROOT = join(process.cwd(), 'dist');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };

async function hint(level) {
  const prompt = `Level "${level.name}" (${level.subtitle}) of Clockwork Climb, a 3D platformer where you can hold R to rewind the last 4 seconds; brass machines rewind with you, teal chronoglass ones do not. In-level signs: ${(level.signs || []).join(' | ')}. Give the player ONE short, playful hint (max 25 words) for this level.`;
  const r = await fetch(`${BASE}/chat/completions`, {
    method: 'POST',
    headers: { authorization: `Bearer ${KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ model: MODEL, max_tokens: 80, messages: [{ role: 'user', content: prompt }] }),
  });
  const j = await r.json();
  return j.choices?.[0]?.message?.content?.trim() || '';
}

createServer(async (req, res) => {
  if (req.url.startsWith('/api/grok-hint')) {
    res.setHeader('content-type', 'application/json');
    if (req.method !== 'POST') return res.end(JSON.stringify({ enabled: !!KEY }));
    if (!KEY) return res.writeHead(503).end(JSON.stringify({ error: 'XAI_API_KEY not set' }));
    let body = '';
    for await (const c of req) body += c;
    try { res.end(JSON.stringify({ hint: await hint(JSON.parse(body || '{}')) })); }
    catch { res.writeHead(502).end(JSON.stringify({ error: 'Grok request failed' })); }
    return;
  }
  const path = normalize(decodeURIComponent(req.url.split('?')[0])).replace(/^(\.\.[/\\])+/, '');
  const file = join(ROOT, path.endsWith('/') ? path + 'index.html' : path);
  try { const data = await readFile(file); res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' }).end(data); }
  catch { res.writeHead(404).end('not found'); }
}).listen(process.env.PORT || 8080, () => console.log(`Clockwork Climb on http://localhost:${process.env.PORT || 8080} (Grok hints ${KEY ? 'on' : 'off'})`));
