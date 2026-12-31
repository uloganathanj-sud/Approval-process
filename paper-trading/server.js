import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as app from './app.js';
import { OrderError } from './engine.js';

const root = path.dirname(fileURLToPath(import.meta.url));
const file = process.env.DATA_FILE || path.join(root, 'data', 'account.json');
const port = Number(process.env.PORT || 4100);

// A damaged file stops the start-up rather than being replaced by an empty account.
app.open(fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {}, (account) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file + '.tmp', JSON.stringify(account, null, 2));
  fs.renameSync(file + '.tmp', file);
});

const bad = (msg) => { throw new OrderError(msg); };
async function body(req) {
  // Requiring JSON makes browsers block other websites from posting orders here.
  if (!req.headers['content-type']?.startsWith('application/json')) bad('Send JSON.');
  let text = '';
  for await (const c of req) { text += c; if (text.length > 1e4) bad('Request too large.'); }
  let parsed;
  try { parsed = JSON.parse(text); } catch { bad('Send valid JSON.'); }
  return parsed && typeof parsed === 'object' ? parsed : bad('Send a JSON object.');
}

const page = path.join(root, 'public', 'index.html');
http.createServer(async (req, res) => {
  const send = (code, data) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(data)); };
  const url = new URL(req.url, 'http://localhost');
  // Refusing other host names stops a website from reaching this server by DNS rebinding.
  if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host ?? '')) return send(403, { error: 'Open this on localhost.' });
  if (req.method === 'GET' && url.pathname === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return fs.createReadStream(page).pipe(res);
  }
  const name = `${req.method} ${url.pathname}`, route = app.routes[name];
  if (!route) return send(404, { error: 'Not found' });
  try {
    send(200, await route(url.searchParams, req.method === 'POST' ? await body(req) : null));
    if (name === 'POST /api/auto') tick();
  } catch (e) {
    if (e instanceof OrderError) return send(400, { error: e.message });
    console.error(e);
    send(502, { error: `Could not get market data: ${e.cause?.message || e.message}` });
  }
}).listen(port, '127.0.0.1', () => console.log(`Paper trading: http://localhost:${port}`));

// Keeps limit orders, stops and auto trades working while no browser tab is open.
let busy = false;
async function tick() {
  if (busy) return;
  busy = true;
  try {
    if (app.news()) await app.pcr();
    if (!app.following()) return;
    await app.state(false);
    if (app.scanDue() && (await app.state()).open) await app.act((await app.ideas()).list);
  } catch (e) { console.error(e); } finally { busy = false; }
}
setInterval(tick, 20e3);
