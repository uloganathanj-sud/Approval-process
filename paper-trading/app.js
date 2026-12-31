// The app itself, shared by server.js (your computer) and gas/main.js (Google Apps Script).
// Apps Script cannot wait for promises, so gas/build.mjs removes the words "async" and "await" here.
// Keep them simple: "await call(...)" and "async (...) =>" only, with no Promise functions.
import * as market from './market.js';
import * as engine from './engine.js';
import { INDICES, COMMODITIES, isStock, isIndex, isCommodity, moving, readRange } from './yahoo.js';
import { analyse, overall, rank } from './analysis.js';
import { newAuto, setAuto, answer, manage, enter } from './auto.js';
import { event, readExit, setExit, startExits, runGuards, addAlert, runAlerts, startDay, checkDay } from './protect.js';
import { NIFTY500 } from './nifty500.js';
import { strongest, choose, keep, unsettled, settle, score } from './today.js';
import { ROOTS, VIX, parseOption, isOption, expiries, chain, optionName, optionPrice } from './options.js';
import { indicators } from './indicators.js';
import { backtest } from './backtest.js';
import { scores } from './scores.js';
import { TOP1000 } from './top1000.js';
import { pcrOf, pcrLast, pcrDue, pcrTodo, addPcr, readPcr, pcrPath, fiiPath, readFii, newestDay } from './pcr.js';

let account, store = () => {};
const save = () => store(account);
export function open(saved, onSave) {
  account = { ...engine.newAccount(), auto: newAuto(), ...saved };
  store = onSave;
  return account;
}

const GOODS = Object.keys(COMMODITIES);
// Options past their last day are settled at the index's close on that day.
async function endOptions(now) {
  const mine = [...new Set([...Object.keys(account.holdings), ...account.orders.filter((o) => o.status === 'PENDING').map((o) => o.symbol), ...account.alerts.map((x) => x.symbol)])];
  for (const s of mine.filter((x) => isOption(x) && now > parseOption(x).ends + 10 * 60e3)) {
    const o = parseOption(s);
    try {
      const { points } = await market.chart(o.index, now - o.ends > 25 * 86400e3 ? '1y' : '1mo');
      const end = points.find((p) => engine.istDate(p[0]) === o.day);
      if (!end) continue;
      const done = engine.expire(account, s, optionPrice(o, end[4], 0, o.ends), now);
      if (done) event(account, `${optionName(o)}: ended at ₹${done.price.toFixed(2)} (${done.pnl >= 0 ? 'profit' : 'loss'} ₹${Math.abs(done.pnl).toFixed(2)})`, now);
      save();
    } catch { /* No index price just now: tried again next time. */ }
  }
}

export async function state(all = true) {
  await endOptions(Date.now());
  const waiting = account.orders.filter((o) => o.status === 'PENDING').map((o) => o.symbol);
  const { quotes, errors } = await market.quotes([...(all ? [...INDICES, ...GOODS, ...account.watchlist] : []), ...Object.keys(account.holdings), ...waiting,
    ...account.alerts.filter((x) => !x.hitAt).map((x) => x.symbol)]);
  const now = Date.now();
  const changed = [
    ...Object.values(quotes).map((q) => engine.toDollars(account, q.symbol, q.k)),
    startDay(account, quotes, now), engine.matchPending(account, quotes, now).length > 0, startExits(account),
    runGuards(account, quotes, now), manage(account, quotes, now), runAlerts(account, quotes, now),
    checkDay(account, engine.summary(account, quotes).equity, now),
  ];
  if (changed.includes(true)) save();
  return {
    summary: engine.summary(account, quotes), journal: engine.journal(account), guards: account.guards,
    alerts: account.alerts, events: account.events, dailyLimit: account.dailyLimit,
    day: account.day?.date === engine.istDate(now) ? account.day : null, quotes, errors, watchlist: account.watchlist,
    orders: account.orders.slice(0, 200), auto: { ...account.auto, trades: account.auto.trades.slice(0, 50) },
    goods: GOODS.map((s) => ({ symbol: s, name: COMMODITIES[s].name })),
    open: Object.values(quotes).some((q) => !isCommodity(q.symbol) && engine.isLive(q, now)),
    goodsOpen: Object.values(quotes).some((q) => isCommodity(q.symbol) && engine.isLive(q, now)),
  };
}

// Large, heavily traded NSE companies scanned for ideas, along with the watchlist and holdings.
const SCAN = ('RELIANCE TCS HDFCBANK ICICIBANK INFY SBIN BHARTIARTL ITC LT HINDUNILVR AXISBANK KOTAKBANK BAJFINANCE '
  + 'MARUTI SUNPHARMA TITAN ULTRACEMCO ASIANPAINT NTPC POWERGRID ONGC TATASTEEL JSWSTEEL HCLTECH WIPRO TECHM M&M '
  + 'ADANIPORTS COALINDIA CIPLA DRREDDY NESTLEIND').split(' ').map((s) => s + '.NS');

export async function ideas(q) {
  const all = q?.get('kind') === 'goods' ? GOODS : [...new Set([...account.watchlist, ...Object.keys(account.holdings).filter(isStock), ...SCAN])];
  const { found, errors } = await market.histories(all);
  const list = Object.entries(found).map(([s, x]) => analyse(s, x.candles, x.company));
  return { list: rank(list), overall: overall(list), failed: Object.keys(errors), reason: Object.values(errors)[0] ?? null, total: all.length };
}

// The strongest of 500 today, plus the score of the lists kept on earlier days.
async function today() {
  for (const p of unsettled(account, Date.now())) {
    try {
      const old = Date.now() - p.at > 4 * 86400e3;
      settle(p, (await market.chart(p.symbol, old ? '1mo' : '5d')).points);
    } catch { /* No price just now: tried again next time. */ }
  }
  const { day, missing } = await market.day(NIFTY500);
  if (!Object.keys(day).length) throw new Error('no prices arrived');
  const now = Date.now(), top = strongest(day);
  const { found } = await market.histories(top.map((x) => x.symbol));
  const list = choose(top, found), asOf = Math.max(...Object.values(day).map((d) => d.time));
  const live = engine.isLive({ price: 1, time: asOf }, now);
  const kept = live && keep(account, list, now);
  save();
  return { list, live, asOf, kept, checked: NIFTY500.length - missing, missing, score: score(account), past: (account.picks ?? []).slice(0, 50) };
}

// The day's put-call ratio, once NSE has published it. "news" is whether to look for it with the page closed.
let looking = false;
export const news = () => pcrOf(account).on && pcrDue(account, Date.now());
export const newsState = () => ({ on: pcrOf(account).on, day: pcrLast(account) });
export async function pcr() {
  const now = Date.now();
  let error = null;
  if (!looking && pcrDue(account, now)) {
    looking = true;
    account.pcr.tried = now;
    const found = [];
    try {
      for (const day of pcrTodo(account, now)) {
        // No file: a holiday, or not published yet. The second one is waited for only while it may still come.
        const text = await market.nseFile(pcrPath(day));
        if (!text) continue;
        const traders = await market.nseFile(fiiPath(day));
        if (!traders && day === newestDay(now)) continue;
        found.push({ ...readPcr(text, day), fii: traders ? readFii(traders) : null });
      }
    } catch (e) { error = e.message; } finally { looking = false; }
    addPcr(account, found, now);
    save();
  }
  return { ...pcrOf(account), error };
}

// Something to follow while nobody has the page open?
export const following = () => account.auto.mode !== 'OFF' || account.orders.some((o) => o.status === 'PENDING')
  || account.auto.trades.some((t) => t.status !== 'CLOSED') || Object.keys(account.guards).length > 0
  || account.alerts.some((x) => !x.hitAt) || Boolean(account.dailyLimit && Object.keys(account.holdings).length);
// Commodities trade into the night, so following one needs longer hours.
export const late = () => [...Object.keys(account.holdings), ...account.orders.filter((o) => o.status === 'PENDING').map((o) => o.symbol),
  ...account.alerts.filter((x) => !x.hitAt).map((x) => x.symbol)].some(isCommodity);
export const scanDue = () => account.auto.mode !== 'OFF' && Date.now() - (account.auto.scannedAt ?? 0) > 30 * 60e3;
export async function act(list) {
  const { quotes } = await market.quotes(list.filter((x) => x.verdict === 'BUY').map((x) => x.symbol));
  enter(account, list, quotes, Date.now());
  account.auto.scannedAt = Date.now();
  save();
}

const bad = (msg) => { throw new engine.OrderError(msg); };
const stock = (s) => (isStock(s) ? s : bad('Choose an NSE or BSE stock.'));
const tradable = (s) => {
  if (!isOption(s)) return isCommodity(s) ? s : stock(s);
  return Date.now() < parseOption(s).ends ? s : bad('This option has ended.');
};

// "part" is how much of the trading day (9:15 to 15:30) the prices cover, so a morning's line does not look like a whole day.
const small = (day) => Object.fromEntries(Object.entries(day).map(([s, { prev, closes, time }]) => {
  const step = Math.max(1, Math.ceil(closes.length / 30)), into = ((time + 5.5 * 3600e3) % 86400e3) / 60e3 - 555;
  return [s, { prev, line: closes.filter((_, i) => i % step === 0 || i === closes.length - 1), part: Math.min(1, Math.max(0.05, into / 370)) }];
}));

export const routes = {
  'GET /api/state': async () => state(),
  'GET /api/ideas': ideas,
  'POST /api/today': today,
  'POST /api/pcr': async (_, b) => {
    if (typeof b.on === 'boolean') { pcrOf(account); account.pcr.on = b.on; save(); }
    const { quotes } = await market.quotes([VIX]);
    const p = await pcr();
    return { ...p, vix: quotes[VIX]?.price ?? null };
  },
  'GET /api/scores': async (q) => {
    const all = [...new Set(String(q.get('symbols') ?? '').split(','))].filter((s) => isStock(s) || isIndex(s) || isCommodity(s)).slice(0, 30);
    const { found, errors } = await market.live(all), now = Date.now();
    return { found: Object.fromEntries(Object.entries(found).map(([s, x]) => [s, { ...scores(x.candles, x.company), live: isCommodity(s) ? engine.istDate(x.candles.at(-1).t) === engine.istDate(now) : moving(x.candles, now) }])), errors };
  },
  'GET /api/search': async (q) => (q.get('q')?.trim() ? market.search(q.get('q').trim().slice(0, 50)) : []),
  'GET /api/chart': async (q) => {
    const s = q.get('symbol');
    const symbol = isIndex(s) ? s : tradable(s), size = q.get('size'), range = (q.get('range') || '1d') + (size ? `@${size}` : '');
    const { size: candle } = readRange(range);
    const data = await market.chart(symbol, range);
    if (!q.get('ind')) return data;
    let lead = [];
    try { lead = (await market.chart(symbol, range + '+')).points; } catch { /* The lines then start later on the chart. */ }
    return { ...data, ind: indicators(data.points, lead, candle !== '1d' && candle !== '1wk') };
  },
  // The three percentages for 20 of the 1000 largest companies at a time: [company, trend, indicators, close, change %].
  'GET /api/rank': async (q) => {
    const from = Math.max(0, Math.floor(Number(q.get('from')) || 0)), all = TOP1000.slice(from, from + 20);
    const { found } = await market.live(all), now = Date.now();
    const row = ({ candles: c, company }) => {
      const s = scores(c, company), n = c.length;
      return [s.company?.pct ?? null, s.trend?.pct ?? null, s.indicators?.pct ?? null, n ? c[n - 1].c : null, n > 1 ? Math.round((c[n - 1].c / c[n - 2].c - 1) * 1e4) / 100 : null, s.asOf];
    };
    return { symbols: all, total: TOP1000.length, rows: all.map((s) => (found[s] ? row(found[s]) : null)), at: now, live: Object.values(found).some((x) => moving(x.candles, now)) };
  },
  // Small day charts for lists: the previous close and about 30 prices of the day.
  'GET /api/spark': async (q) => {
    const all = [...new Set(String(q.get('symbols') ?? '').split(','))].filter((s) => isStock(s) || isIndex(s)).slice(0, 60);
    return all.length ? small((await market.day(all)).day) : {};
  },
  'GET /api/movers': async () => {
    const { day } = await market.day(TOP1000.slice(0, 100));
    const list = Object.entries(day).filter(([, d]) => d.prev > 0).map(([symbol, d]) => ({ symbol, price: d.closes.at(-1), chg: (d.closes.at(-1) / d.prev - 1) * 100 })).sort((a, b) => b.chg - a.chg);
    if (!list.length) throw new Error('no prices arrived');
    const up = list.filter((x) => x.chg > 0).slice(0, 5), down = list.filter((x) => x.chg < 0).slice(-5).reverse();
    return { up, down, time: Math.max(...Object.values(day).map((d) => d.time)), lines: small(Object.fromEntries([...up, ...down].map((x) => [x.symbol, day[x.symbol]]))) };
  },
  'GET /api/options': async (q) => {
    const root = q.get('root') === 'BANKNIFTY' ? 'BANKNIFTY' : 'NIFTY', dates = expiries(root, Date.now());
    const day = dates.includes(q.get('day')) ? q.get('day') : dates[0];
    const { quotes, errors } = await market.quotes([ROOTS[root].index, VIX]), i = quotes[ROOTS[root].index], v = quotes[VIX];
    if (!i || !v) throw new Error(Object.values(errors)[0]);
    return { root, day, dates, spot: i.price, vix: v.price, ...chain(root, day, i.price, v.price, i.time) };
  },
  'POST /api/orders': async (_, b) => {
    const symbol = tradable(b.symbol);
    const o = parseOption(symbol);
    if (o && b.qty % o.lot) bad(`Options trade in lots of ${o.lot}.`);
    if (o && b.side === 'BUY' && !expiries(o.root, Date.now()).includes(o.day)) bad('That expiry date is not offered.');
    const q = await market.quote(symbol);
    engine.toDollars(account, symbol, q.k);
    const exit = b.side === 'BUY' && b.exit ? readExit(b.exit, b.type === 'LIMIT' ? b.limit : q.price, symbol, q.k) : null;
    if (exit && account.auto.trades.some((t) => t.symbol === symbol && t.status === 'HELD')) bad('Auto trading already manages the stop and target for this stock.');
    const order = engine.placeOrder(account, { ...b, symbol }, q, Date.now());
    if (exit) order.exit = exit;
    if (typeof b.note === 'string' && b.note.trim()) order.note = b.note.trim().slice(0, 300);
    startExits(account);
    save();
    return order;
  },
  'GET /api/backtest': async (q) => {
    const num = (k, max, need) => {
      if (!q.get(k) && !need) return null;
      const n = Number(q.get(k));
      return n > 0 && n <= max ? n : bad('Enter percentages above zero; the stop loss must be under 100.');
    };
    const x = { entry: q.get('entry') === 'ALWAYS' ? 'ALWAYS' : 'TREND', stop: num('stop', 99, true), target: num('target', 1000), step: num('step', 100), move: num('move', 100) };
    if ((x.step == null) !== (x.move == null)) bad('Fill in both trailing amounts.');
    if (isOption(q.get('symbol'))) bad('Backtests are not available for options.');
    return backtest(await market.candles(isIndex(q.get('symbol')) ? q.get('symbol') : tradable(q.get('symbol'))), x) ?? bad('This stock does not have enough history.');
  },
  'POST /api/exit': async (_, b) => {
    const s = tradable(b.symbol), q = await market.quote(s);
    engine.toDollars(account, s, q.k);
    setExit(account, s, b, q.price, q.k); save(); return {};
  },
  'POST /api/alert': async (_, b) => {
    const s = tradable(b.symbol), q = await market.quote(s);
    engine.toDollars(account, s, q.k);
    addAlert(account, s, b.price, q); save(); return {};
  },
  'POST /api/alert-remove': async (_, b) => { account.alerts = account.alerts.filter((x) => x.id !== b.id); save(); return {}; },
  'POST /api/limit': async (_, b) => {
    if (b.amount !== null && !(Number.isFinite(b.amount) && b.amount > 0)) bad('Enter an amount above zero, or leave it empty for no limit.');
    account.dailyLimit = b.amount; save(); return {};
  },
  'POST /api/note': async (_, b) => {
    const o = account.orders.find((x) => x.id === b.id) ?? bad('Order not found.');
    o.note = String(b.note ?? '').trim().slice(0, 300); save(); return {};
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
  'POST /api/auto': async (_, b) => { setAuto(account, b, Date.now()); account.auto.scannedAt = 0; save(); return {}; },
  'POST /api/answer': async (_, b) => {
    const t = account.auto.trades.find((x) => x.id === b.id) ?? bad('That suggestion is no longer open.');
    const q = b.yes === true ? await market.quote(t.symbol) : null;
    answer(account, b.id, b.yes === true, q, Date.now());
    save();
    return {};
  },
  'POST /api/reset': async (_, b) => {
    if (!(Number.isFinite(b.cash) && b.cash >= 1000 && b.cash <= 1e9)) bad('Choose an amount from ₹1,000 to ₹100 crore.');
    account = { ...engine.newAccount(b.cash), watchlist: account.watchlist, picks: account.picks, pcr: account.pcr, auto: newAuto() };
    save();
    return {};
  },
};

