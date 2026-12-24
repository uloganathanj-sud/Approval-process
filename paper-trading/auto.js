// Trades "BUY" ideas with practice money: buys at the plan price and sells by the plan.
// FULL does it alone. CONFIRM asks before each buy; saying yes also accepts the plan's sell prices.
import { placeOrder, cancelOrder, reservedQty, isLive, istDate, OrderError } from './engine.js';
import { newGuard, ratchet, event } from './protect.js';
export const SLOTS = 5;
const DAY = 86400e3;
const FILL_DAYS = 7, HOLD_DAYS = 28; // calendar days, about 5 and 20 trading days

export const newAuto = () => ({ mode: 'OFF', budget: 100000, trail: false, trades: [] });
const active = (a) => a.auto.trades.filter((t) => t.status !== 'CLOSED');
const close = (t, reason, now) => Object.assign(t, { status: 'CLOSED', reason, closedAt: now });

export function setAuto(a, { mode, budget, trail = false }, now) {
  if (!['OFF', 'CONFIRM', 'FULL'].includes(mode)) throw new OrderError('Choose off, confirm or full.');
  if (!(Number.isFinite(budget) && budget >= 5000 && budget <= 1e9)) throw new OrderError('Set an amount of at least ₹5,000.');
  Object.assign(a.auto, { mode, budget, trail: trail === true });
  if (mode === 'OFF') for (const t of active(a)) {
    if (t.status === 'ASK') close(t, 'TURNED_OFF', now);
    else if (t.status === 'WAITING')     if (a.orders.find((o) => o.id === t.orderId)?.status === 'PENDING') { cancelOrder(a, t.orderId, now); close(t, 'TURNED_OFF', now); }
  }
}

// Follows open auto trades. Runs even when auto is off, so shares it bought keep their stop.
export function manage(a, quotes, now) {
  let changed = false;
  for (const t of active(a)) {
    if (t.status === 'ASK') {
      if (now - t.createdAt > DAY) { close(t, 'NOT_ANSWERED', now); changed = true; }
      continue;
    }
    if (t.status === 'WAITING') {
      const o = a.orders.find((x) => x.id === t.orderId);
      if (o.status === 'FILLED') { Object.assign(t, { status: 'HELD', bought: o.price, heldAt: o.filledAt }); changed = true; }
      else if (o.status === 'CANCELLED') { close(t, 'CANCELLED', now); changed = true; continue; }
      else {
        if (now - t.createdAt > FILL_DAYS * DAY) { cancelOrder(a, o.id, now); close(t, 'NOT_REACHED', now); changed = true; }
        continue;
      }
    }
    const held = a.holdings[t.symbol]?.qty ?? 0;
    if (!held) { close(t, 'SOLD_BY_YOU', now); changed = true; continue; }
    const q = quotes[t.symbol];
    if (!q || !isLive(q, now)) continue;
    // Trailing moves the stop up by half the starting risk each time the price gains that much.
    if (a.auto.trail && q.price > t.stop && q.price < t.target) {
      const step = (t.buy - (t.guard?.start ?? t.stop)) / 2;
      t.guard ??= newGuard({ stop: t.stop, target: t.target, step, move: step }, t.buy);
      if (ratchet(t.guard, q.price)) { t.stop = t.guard.stop; changed = true; event(a, `${t.symbol}: auto stop loss raised to ₹${t.stop.toFixed(2)}`, now, true); }
    }
    const reason = q.price <= t.stop ? (t.guard && t.stop > t.guard.start ? 'TRAIL' : 'STOP') : q.price >= t.target ? 'TARGET' : now - t.heldAt > HOLD_DAYS * DAY ? 'TIME' : null;
    const qty = Math.min(t.qty, held - reservedQty(a, t.symbol));
    if (!reason || qty < 1) continue;
    const o = placeOrder(a, { symbol: t.symbol, side: 'SELL', type: 'MARKET', qty }, q, now);
    Object.assign(o, { auto: true, reason });
    event(a, `${t.symbol}: auto sold ${qty} at ₹${o.price.toFixed(2)}`, now);
    close(Object.assign(t, { sold: o.price, pnl: o.pnl }), reason, now);
    changed = true;
  }
  return changed;
}

function buy(a, t, q, now) {
  const o = placeOrder(a, { symbol: t.symbol, side: 'BUY', type: 'LIMIT', qty: t.qty, limit: t.buy }, q, now);
  o.auto = true;
  Object.assign(t, { orderId: o.id, status: 'WAITING', createdAt: now });
}

// Your yes or no to a suggested buy.
export function answer(a, id, yes, q, now) {
  const t = a.auto.trades.find((x) => x.id === id);
  if (t?.status !== 'ASK') throw new OrderError('That suggestion is no longer open.');
  if (!yes) return close(t, 'DECLINED', now);
  if (q.price <= t.stop) throw new OrderError('The price has already fallen below the stop, so this idea no longer holds.');
  buy(a, t, q, now);
  return t;
}

// Splits the budget into equal slots and never holds the same stock twice.
export function enter(a, ideas, quotes, now) {
  if (a.auto.mode === 'OFF' || (a.day?.halted && a.day.date === istDate(now))) return 0;
  const slice = a.auto.budget / SLOTS;
  let used = active(a).reduce((s, t) => s + t.qty * t.buy, 0), placed = 0;
  for (const i of ideas) {
    if (active(a).length >= SLOTS) break;
    const q = quotes[i.symbol];
    if (i.verdict !== 'BUY' || !q || !isLive(q, now) || q.price <= i.plan.stop) continue;
    if (a.holdings[i.symbol] || a.auto.trades.some((t) => t.symbol === i.symbol && (t.status !== 'CLOSED' || t.signal === i.asOf))) continue;
    const qty = Math.floor(Math.min(slice, a.auto.budget - used) / (i.plan.buy * 1.002));
    if (qty < 1) continue;
    const t = { id: a.nextId++, symbol: i.symbol, orderId: null, qty, ...i.plan, past: i.past, signal: i.asOf, status: 'ASK', createdAt: now };
    try {
      if (a.auto.mode === 'FULL') buy(a, t, q, now);
      a.auto.trades.unshift(t);
      event(a, t.status === 'ASK' ? `${t.symbol}: buy ${qty} at ₹${t.buy.toFixed(2)} or less? Waiting for your answer.` : `${t.symbol}: auto order to buy ${qty} at ₹${t.buy.toFixed(2)}`, now);
      used += qty * i.plan.buy; placed++;
    } catch (e) { if (!(e instanceof OrderError)) throw e; } // usually not enough free cash
  }
  return placed;
}
