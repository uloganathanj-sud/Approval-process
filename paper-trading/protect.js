// Stop loss, target, trailing stop, price alerts and the daily loss limit.
import { placeOrder, cancelOrder, isLive, istDate, show, OrderError } from './engine.js';
const r2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const fine = (n) => (n < 10 ? Math.round(n * 1e4) / 1e4 : r2(n)); // copper and gas move in fractions of a cent

// Quiet events are shown in the app but not emailed.
export function event(a, text, now, quiet = false) {
  a.events.unshift({ id: a.nextId++, text, at: now, quiet });
  a.events.length = Math.min(a.events.length, 100);
}

// Checks { stop, target, step, move } against a price. Returns null when nothing is set.
export function readExit(x, price, symbol, k) {
  const get = (k, name) => {
    if (x?.[k] == null) return null;
    if (!Number.isFinite(x[k]) || x[k] <= 0) throw new OrderError(`${name} must be above zero.`);
    return x[k];
  };
  const e = { stop: get('stop', 'Stop loss'), target: get('target', 'Target'), step: get('step', 'Trailing step'), move: get('move', 'Trailing move') };
  if (e.stop != null && e.stop >= price) throw new OrderError(`The stop loss must be below ${show(symbol, price, k)}.`);
  if (e.target != null && e.target <= price) throw new OrderError(`The target must be above ${show(symbol, price, k)}.`);
  if ((e.step == null) !== (e.move == null)) throw new OrderError('Fill in both trailing amounts.');
  if (e.step != null && e.stop == null) throw new OrderError('A trailing stop needs a starting stop loss.');
  return e.stop == null && e.target == null ? null : e;
}

export const newGuard = (e, base) => ({ ...e, start: e.stop, base, high: base });

// Every `step` the price rises above `base`, the stop rises by `move`. It never comes down, and it
// stays at least one step below the level reached so that raising it cannot itself cause a sale.
// Example: base 100, stop 90, step 5, move 5 gives 105 -> 95, 110 -> 100, 115 -> 105.
export function ratchet(g, price) {
  g.high = Math.max(g.high, price);
  if (g.step == null) return false;
  const n = Math.floor((g.high - g.base) / g.step + 1e-9);
  const stop = n > 0 ? fine(Math.min(g.start + n * g.move, g.base + (n - 1) * g.step)) : g.stop;
  if (stop <= g.stop) return false;
  g.stop = stop;
  return true;
}

const autoHas = (a, s) => a.auto?.trades.some((t) => t.symbol === s && t.status === 'HELD');

export function setExit(a, symbol, x, price, k) {
  if (!a.holdings[symbol]) throw new OrderError('You do not hold this stock.');
  if (autoHas(a, symbol)) throw new OrderError('Auto trading already manages the stop and target for this stock.');
  const e = readExit(x, price, symbol, k), old = a.guards[symbol];
  // Amounts typed in rupees come back in dollars a hair off, so for commodities nearly equal counts as unchanged.
  const same = (n) => old[n] === e[n] || (k && old[n] != null && e[n] != null && Math.abs(old[n] - e[n]) < old[n] * 1e-3);
  if (!e) { delete a.guards[symbol]; return; }
  // Changing only the target keeps the trail where it is.
  if (old && same('stop') && same('step') && same('move')) old.target = e.target;
  else a.guards[symbol] = newGuard(e, price);
}

// Turns the exits saved on buy orders into live ones once those orders fill.
export function startExits(a) {
  let changed = false;
  for (const o of a.orders) if (o.exit && o.status !== 'PENDING') {
    if (o.status === 'FILLED' && a.holdings[o.symbol]) a.guards[o.symbol] = newGuard(o.exit, o.price);
    delete o.exit;
    changed = true;
  }
  return changed;
}

export function runGuards(a, quotes, now) {
  let changed = false;
  for (const [symbol, g] of Object.entries(a.guards)) {
    const held = a.holdings[symbol]?.qty;
    if (!held) { delete a.guards[symbol]; changed = true; continue; }
    const q = quotes[symbol];
    if (!q || !isLive(q, now)) continue;
    const reason = g.stop != null && q.price <= g.stop ? (g.stop > g.start ? 'TRAIL' : 'STOP')
      : g.target != null && q.price >= g.target ? 'TARGET' : null;
    if (!reason) {
      const high = g.high;
      if (ratchet(g, q.price)) event(a, `${symbol}: stop loss raised to ${show(symbol, g.stop, q.k)}`, now, true);
      changed ||= g.high !== high;
      continue;
    }
    // A waiting sell order would hold the shares back, so it gives way.
    for (const o of a.orders) if (o.symbol === symbol && o.side === 'SELL' && o.status === 'PENDING') cancelOrder(a, o.id, now);
    const o = placeOrder(a, { symbol, side: 'SELL', type: 'MARKET', qty: held }, q, now);
    o.reason = reason;
    delete a.guards[symbol];
    event(a, `${symbol}: ${reason === 'TARGET' ? 'target' : 'stop loss'} reached, sold ${held} at ${show(symbol, o.price, q.k)} (${o.pnl >= 0 ? 'profit' : 'loss'} ₹${Math.abs(o.pnl).toFixed(2)})`, now);
    changed = true;
  }
  return changed;
}

export function addAlert(a, symbol, price, q) {
  if (!Number.isFinite(price) || price <= 0) throw new OrderError('Enter a price above zero.');
  if (price === q.price) throw new OrderError('The price is already there.');
  if (a.alerts.length >= 50) throw new OrderError('Remove an old alert first; 50 is the most.');
  a.alerts.unshift({ id: a.nextId++, symbol, price, dir: price > q.price ? 'ABOVE' : 'BELOW', hitAt: null });
}

export function runAlerts(a, quotes, now) {
  let changed = false;
  for (const x of a.alerts) {
    const q = quotes[x.symbol];
    if (x.hitAt || !q || (x.dir === 'ABOVE' ? q.price < x.price : q.price > x.price)) continue;
    x.hitAt = now;
    event(a, `${x.symbol} is ${x.dir === 'ABOVE' ? 'above' : 'below'} ${show(x.symbol, x.price, q.k)}, now ${show(x.symbol, q.price, q.k)}`, now);
    changed = true;
  }
  return changed;
}

// Marks the start of a trading day, valuing holdings at the previous close so overnight gaps count.
export function startDay(a, quotes, now) {
  const date = istDate(now);
  if (a.day?.date === date || !Object.values(quotes).some((q) => isLive(q, now))) return false;
  let start = a.cash;
  for (const [s, h] of Object.entries(a.holdings)) {
    if (!quotes[s]) return false;
    // Commodities open first: a share that has not traded today is still at its previous close.
    const q = quotes[s];
    start += h.qty * (istDate(q.time ?? now) === date ? q.prev ?? q.price : q.price) * (q.k ?? 1);
  }
  a.day = { date, start: r2(start), halted: false };
  return true;
}

// Stops buying for the rest of the day once the loss reaches the limit. Selling stays possible.
export function checkDay(a, equity, now) {
  if (!a.dailyLimit || equity == null || a.day?.date !== istDate(now) || a.day.halted) return false;
  if (a.day.start - equity < a.dailyLimit) return false;
  a.day.halted = true;
  for (const o of a.orders) if (o.side === 'BUY' && o.status === 'PENDING') cancelOrder(a, o.id, now);
  event(a, `Daily loss limit of ₹${a.dailyLimit.toFixed(2)} reached. No more buying today.`, now);
  return true;
}
