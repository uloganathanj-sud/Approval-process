// Paper-trading rules: no network, no clock and no file access, so they can be tested alone.
export const START_CASH = 1000000;
const r2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

export class OrderError extends Error {}

export function newAccount(cash = START_CASH) {
  return {
    startCash: cash, cash, realized: 0, nextId: 1, holdings: {}, orders: [],
    guards: {}, alerts: [], events: [], dailyLimit: null, day: null,
    watchlist: ['RELIANCE.NS', 'TCS.NS', 'HDFCBANK.NS', 'INFY.NS', 'SBIN.NS'],
  };
}

export const istDate = (t) => new Date(t + 5.5 * 3600e3).toISOString().slice(0, 10);

// Commodities (symbols ending .MC) trade 09:00-23:30, shares 09:15-15:30, both Monday to Friday.
const isMcx = (symbol) => typeof symbol === 'string' && symbol.endsWith('.MC');

// Approximate charges: NSE equity delivery with a zero-brokerage broker, or MCX futures at up to ₹20 an order.
export function charges(side, value, symbol) {
  if (isMcx(symbol)) {
    const fees = Math.min(20, value * 0.0003) + value * 0.000022;
    return r2(fees * 1.18 + (side === 'SELL' ? value * 0.0001 : value * 0.00002));
  }
  if (typeof symbol === 'string' && symbol.endsWith('.FO')) { // index options: ₹20 an order, tax on the sale
    const fees = 20 + value * 0.0003513;
    return r2(fees * 1.18 + (side === 'SELL' ? value * 0.0015 : value * 0.00003));
  }
  const stt = value * 0.001;
  const exchange = value * 0.0000297;
  const sebi = value * 0.000001;
  const stamp = side === 'BUY' ? value * 0.00015 : 0;
  return r2(stt + exchange + sebi + stamp + (exchange + sebi) * 0.18);
}

const buyCost = (qty, price, symbol) => r2(qty * price + charges('BUY', qty * price, symbol));
const pending = (a) => a.orders.filter((o) => o.status === 'PENDING');
export const reservedCash = (a) =>
  r2(pending(a).filter((o) => o.side === 'BUY').reduce((s, o) => s + buyCost(o.qty, o.limit, o.symbol), 0));
export const reservedQty = (a, symbol) =>
  pending(a).filter((o) => o.side === 'SELL' && o.symbol === symbol).reduce((s, o) => s + o.qty, 0);

// Open means: weekday, trading hours in IST, and a trade in the last 20 minutes.
// The freshness test also covers exchange holidays without a holiday list.
export function isLive(quote, now) {
  const ist = new Date(now + 5.5 * 3600e3);
  const mins = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  const weekday = ist.getUTCDay() >= 1 && ist.getUTCDay() <= 5;
  return weekday && (isMcx(quote.symbol) ? mins >= 540 && mins < 1410 : mins >= 555 && mins < 930) && now - quote.time < 20 * 60e3;
}

function fill(a, order, price, now) {
  const value = r2(order.qty * price);
  const fee = charges(order.side, value, order.symbol);
  if (order.side === 'BUY') {
    const h = a.holdings[order.symbol] ?? { qty: 0, cost: 0 };
    a.holdings[order.symbol] = { qty: h.qty + order.qty, cost: r2(h.cost + value + fee) };
    a.cash = r2(a.cash - value - fee);
  } else {
    const h = a.holdings[order.symbol];
    const cost = order.qty === h.qty ? h.cost : r2((h.cost * order.qty) / h.qty);
    order.pnl = r2(value - fee - cost);
    a.realized = r2(a.realized + order.pnl);
    a.cash = r2(a.cash + value - fee);
    if (order.qty === h.qty) delete a.holdings[order.symbol];
    else a.holdings[order.symbol] = { qty: h.qty - order.qty, cost: r2(h.cost - cost) };
  }
  Object.assign(order, { status: 'FILLED', price, fee, filledAt: now });
}

const crosses = (o, price) => (o.side === 'BUY' ? price <= o.limit : price >= o.limit);

export function placeOrder(a, { symbol, side, type, qty, limit }, quote, now) {
  if (side !== 'BUY' && side !== 'SELL') throw new OrderError('Side must be BUY or SELL.');
  if (type !== 'MARKET' && type !== 'LIMIT') throw new OrderError('Type must be MARKET or LIMIT.');
  if (!Number.isInteger(qty) || qty < 1 || qty > 1e6) throw new OrderError('Quantity must be a whole number from 1 to 1,000,000.');
  if (type === 'LIMIT' && !(Number.isFinite(limit) && limit > 0)) throw new OrderError('Enter a limit price above zero.');
  const live = isLive(quote, now);
  if (type === 'MARKET' && !live) throw new OrderError('The market is closed. Place a limit order and it will wait for the market to open.');

  if (side === 'BUY') {
    if (a.day?.halted && a.day.date === istDate(now)) throw new OrderError('Daily loss limit reached: no more buying today. You can still sell.');
    const need = buyCost(qty, type === 'LIMIT' ? limit : quote.price, symbol);
    const free = r2(a.cash - reservedCash(a));
    if (need > free) throw new OrderError(`Not enough cash: this needs ₹${need.toFixed(2)} and ₹${free.toFixed(2)} is free.`);
  } else {
    const free = (a.holdings[symbol]?.qty ?? 0) - reservedQty(a, symbol);
    if (qty > free) throw new OrderError(`You have ${free} free to sell. Short selling is not supported.`);
  }
  const order = { id: a.nextId++, symbol, side, type, qty, limit: type === 'LIMIT' ? limit : null, status: 'PENDING', createdAt: now };
  a.orders.unshift(order);
  if (type === 'MARKET' || (live && crosses(order, quote.price))) fill(a, order, quote.price, now);
  return order;
}

// An option that has ended pays what it is worth, often nothing.
export function expire(a, symbol, price, now) {
  for (const o of pending(a)) if (o.symbol === symbol) cancelOrder(a, o.id, now);
  delete a.guards[symbol];
  a.alerts = a.alerts.filter((x) => x.symbol !== symbol);
  const qty = a.holdings[symbol]?.qty;
  if (!qty) return null;
  const order = { id: a.nextId++, symbol, side: 'SELL', type: 'EXPIRY', qty, limit: null, status: 'PENDING', createdAt: now, reason: 'EXPIRED' };
  a.orders.unshift(order);
  fill(a, order, price, now);
  order.pnl = r2(order.pnl + order.fee); // no charges when it simply ends
  a.realized = r2(a.realized + order.fee); a.cash = r2(a.cash + order.fee); order.fee = 0;
  return order;
}

// Fills waiting limit orders at the latest traded price. Returns the orders that filled.
export function matchPending(a, quotes, now) {
  const done = [];
  for (const o of pending(a).reverse()) {
    const q = quotes[o.symbol];
    if (q && isLive(q, now) && crosses(o, q.price)) { fill(a, o, q.price, now); done.push(o); }
  }
  return done;
}

export function cancelOrder(a, id, now) {
  const o = a.orders.find((x) => x.id === id);
  if (!o || o.status !== 'PENDING') throw new OrderError('That order is not waiting, so it cannot be cancelled.');
  Object.assign(o, { status: 'CANCELLED', cancelledAt: now });
  return o;
}

// How closed trades went: every sale counts as one trade.
export function journal(a) {
  const p = a.orders.filter((o) => o.pnl != null).map((o) => o.pnl);
  const win = p.filter((x) => x > 0), loss = p.filter((x) => x <= 0);
  const avg = (l) => (l.length ? r2(l.reduce((x, y) => x + y, 0) / l.length) : null);
  return { trades: p.length, wins: win.length, avgWin: avg(win), avgLoss: avg(loss), best: p.length ? Math.max(...p) : null, worst: p.length ? Math.min(...p) : null };
}

export function summary(a, quotes) {
  let value = 0, cost = 0, complete = true;
  const holdings = Object.entries(a.holdings).map(([symbol, h]) => {
    const q = quotes[symbol];
    const now = q ? r2(h.qty * q.price) : null;
    if (q) { value += now; cost += h.cost; } else complete = false;
    return { symbol, qty: h.qty, avg: r2(h.cost / h.qty), cost: h.cost, price: q?.price ?? null, value: now, pnl: q ? r2(now - h.cost) : null };
  });
  // Without a price for every holding a total would be wrong, so none is given.
  return {
    cash: a.cash, reserved: reservedCash(a), startCash: a.startCash, realized: a.realized, holdings,
    unrealized: complete ? r2(value - cost) : null, equity: complete ? r2(a.cash + value) : null,
  };
}
