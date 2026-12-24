import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as market from './market.js';
import * as engine from './engine.js';
import { analyse, overall, rank } from './analysis.js';
import { newAuto, setAuto, answer, manage, enter } from './auto.js';

const root = path.dirname(fileURLToPath(import.meta.url));
const file = process.env.DATA_FILE || path.join(root, 'data', 'account.json');
const port = Number(process.env.PORT || 4100);

// A damaged file stops the start-up rather than being replaced by an empty account.
let account = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : engine.newAccount();
account.auto ??= newAuto();
function save() {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file + '.tmp', JSON.stringify(account, null, 2));
  fs.renameSync(file + '.tmp', file);
}

const INDICES = ['^NSEI', '^BSESN'];
async function state() {
  const waiting = account.orders.filter((o) => o.status === 'PENDING').map((o) => o.symbol);
  const { quotes, errors } = await market.quotes([...INDICES, ...account.watchlist, ...Object.keys(account.holdings), ...waiting]);
  const now = Date.now();
  const filled = engine.matchPending(account, quotes, now).length;
  if (manage(account, quotes, now) || filled) save();
  return {
    summary: engine.summary(account, quotes), quotes, errors, watchlist: account.watchlist,
    orders: account.orders.slice(0, 200), auto: { ...account.auto, trades: account.auto.trades.slice(0, 50) },
    open: Object.values(quotes).some((q) => engine.isLive(q, now)),
  };
}

// Large, heavily traded NSE companies scanned for ideas, along with the watchlist and holdings.
const SCAN = ('RELIANCE TCS HDFCBANK ICICIBANK INFY SBIN BHARTIARTL ITC LT HINDUNILVR AXISBANK KOTAKBANK BAJFINANCE '
  + 'MARUTI SUNPHARMA TITAN ULTRACEMCO ASIANPAINT NTPC POWERGRID ONGC TATASTEEL JSWSTEEL HCLTECH WIPRO TECHM M&M '
  + 'ADANIPORTS COALINDIA CIPLA DRREDDY NESTLEIND').split(' ').map((s) => s + '.NS');

async function ideas() {
  const todo = [...new Set([...account.watchlist, ...Object.keys(account.holdings), ...SCAN])];
  const total = todo.length, list = [], failed = [];
  let reason = null;
  // Four at a time, to stay polite to the data source.
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let s; (s = todo.shift());) {
      try { const [c, f] = await Promise.all([market.candles(s), market.company(s)]); list.push(analyse(s, c, f)); } catch (e) { failed.push(s); reason = e.cause?.message || e.message; }
    }
  }));
  return { list: rank(list), overall: overall(list), failed, reason, total };
}

const bad = (msg) => { throw new engine.OrderError(msg); };
const stock = (s) => (market.isStock(s) ? s : bad('Choose an NSE or BSE stock.'));

const routes = {
  'GET /api/state': state,
  'GET /api/ideas': ideas,
  'GET /api/search': async (q) => (q.get('q')?.trim() ? market.search(q.get('q').trim().slice(0, 50)) : []),
  'GET /api/chart': async (q) => {
    const s = q.get('symbol');
    return market.chart(market.isIndex(s) ? s : stock(s), q.get('range') || '1d');
  },
  'POST /api/orders': async (_, b) => {
    const symbol = stock(b.symbol);
    const q = await market.quote(symbol);
    const order = engine.placeOrder(account, { ...b, symbol }, q, Date.now());
    save();
    return order;
  },
  'POST /api/cancel': async (_, b) => { const o = engine.cancelOrder(account, b.id, Date.now()); save(); return o; },
  'POST /api/watch': async (_, b) => {
    const s = stock(b.symbol);
    const rest = account.watchlist.filter((x) => x !== s);
    if (b.on && rest.length >= 30) bad('The watchlist holds up to 30 stocks.');
    account.watchlist = b.on ? [...rest, s] : rest;
    save();
    return account.watchlist;
  },
  'POST /api/auto': async (_, b) => { setAuto(account, b, Date.now()); save(); lastScan = 0; tick(); return {}; },
  'POST /api/answer': async (_, b) => {
    const t = account.auto.trades.find((x) => x.id === b.id) ?? bad('That suggestion is no longer open.');
    const q = b.yes === true ? await market.quote(t.symbol) : null;
    answer(account, b.id, b.yes === true, q, Date.now());
    save();
    return {};
  },
  'POST /api/reset': async (_, b) => {
    if (!(Number.isFinite(b.cash) && b.cash >= 1000 && b.cash <= 1e9)) bad('Choose an amount from ₹1,000 to ₹100 crore.');
    account = { ...engine.newAccount(b.cash), watchlist: account.watchlist, auto: newAuto() };
    save();
    return {};
  },
};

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
  const route = routes[`${req.method} ${url.pathname}`];
  if (!route) return send(404, { error: 'Not found' });
  try {
    send(200, await route(url.searchParams, req.method === 'POST' ? await body(req) : null));
  } catch (e) {
    if (e instanceof engine.OrderError) return send(400, { error: e.message });
    console.error(e);
    send(502, { error: `Could not get market data: ${e.cause?.message || e.message}` });
  }
}).listen(port, '127.0.0.1', () => console.log(`Paper trading: http://localhost:${port}`));

// Keeps limit orders and auto trades working while no browser tab is open.
let busy = false, lastScan = 0;
async function tick() {
  const following = account.orders.some((o) => o.status === 'PENDING') || account.auto.trades.some((t) => t.status !== 'CLOSED');
  if (busy || !(following || account.auto.mode !== 'OFF')) return;
  busy = true;
  try {
    const { open } = await state();
    if (account.auto.mode !== 'OFF' && open && Date.now() - lastScan > 30 * 60e3) {
      lastScan = Date.now();
      const { list } = await ideas();
      const { quotes } = await market.quotes(list.filter((x) => x.verdict === 'BUY').map((x) => x.symbol));
      if (enter(account, list, quotes, Date.now())) save();
    }
  } catch (e) { console.error(e); } finally { busy = false; }
}
setInterval(tick, 20e3);
