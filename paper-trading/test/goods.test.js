import test from 'node:test';
import assert from 'node:assert/strict';
import { newAccount, placeOrder, isLive, charges, toDollars, summary, reservedCash, matchPending } from '../engine.js';
import { withRate, isCommodity } from '../yahoo.js';
import { startDay } from '../protect.js';

const at = (t) => Date.parse(`2026-12-23T${t}:00+05:30`);
const G = 'GOLD.MC';

test('commodities trade 09:00 to 23:30, shares do not', () => {
  const live = (symbol, t) => isLive({ symbol, price: 1, time: at(t) }, at(t));
  assert.deepEqual(['08:59', '09:00', '21:00', '23:29', '23:30'].map((t) => live(G, t)), [false, true, true, true, false]);
  assert.equal(live('TCS.NS', '21:00'), false);
  const a = newAccount(100000);
  const o = placeOrder(a, { symbol: G, side: 'BUY', type: 'MARKET', qty: 2 }, { symbol: G, price: 10000, time: at('21:00') }, at('21:00'));
  assert.equal(o.fee, charges('BUY', 20000, G));
  assert.ok(o.fee < 9 && a.cash === 80000 - o.fee);
});

test('the price stays in dollars and only practice money is counted in rupees', () => {
  const { quote, points } = withRate({ quote: { price: 3110.34768, prev: 3000, time: at('21:00') }, points: [[5, 1, 2, 1, 2]] }, { quote: { price: 90 } }, G);
  assert.deepEqual([quote.price, quote.prev, quote.symbol, Math.round(quote.k * 1e4) / 1e4, points[0][4]], [3110.34768, 3000, G, 2.8936, 2]);
  const a = newAccount(100000), o = placeOrder(a, { symbol: G, side: 'BUY', type: 'MARKET', qty: 2 }, quote, at('21:00'));
  assert.equal(o.price, 3110.34768); assert.equal(o.fee, charges('BUY', 18000, G)); assert.equal(a.cash, 82000 - o.fee);
  const h = summary(a, { [G]: { ...quote, price: 2 * quote.price } }).holdings[0];
  assert.deepEqual([h.value, h.avgUsd], [36000, 3110.34768]);
  placeOrder(a, { symbol: G, side: 'BUY', type: 'LIMIT', qty: 1, limit: 3000 }, quote, at('21:00'));
  assert.ok(Math.abs(reservedCash(a) - 8681) < 10);
  assert.throws(() => placeOrder(a, { symbol: G, side: 'BUY', type: 'MARKET', qty: 9 }, quote, at('21:00')), /₹/);
  matchPending(a, { [G]: { ...quote, price: 2990 } }, at('21:00'));
  assert.equal(a.holdings[G].qty, 3); assert.ok(Math.abs(a.holdings[G].usd - 2 * 3110.34768 - 2990) < 1e-6);
  assert.equal(isCommodity('toString'), false);
});

test('waiting orders, stops and alerts from the rupee days are turned into dollars once', () => {
  const a = newAccount(100000);
  a.holdings = { [G]: { qty: 2, cost: 18000 } };
  a.orders = [{ id: 1, symbol: G, side: 'BUY', status: 'PENDING', qty: 1, limit: 8000, exit: { stop: 7000, target: null } }, { id: 2, symbol: 'TCS.NS', side: 'BUY', status: 'PENDING', qty: 1, limit: 100 }, { id: 3, symbol: G, side: 'BUY', status: 'FILLED', qty: 2, price: 9000 }];
  a.guards = { [G]: { stop: 8000, target: 10000, step: null, start: 8000, base: 9000, high: 9000 } }; a.alerts = [{ symbol: G, price: 9600 }];
  assert.equal(toDollars(a, G, 2), true); assert.equal(toDollars(a, G, 2), false); assert.equal(toDollars(a, 'TCS.NS', undefined), false);
  assert.deepEqual([a.orders[0].limit, a.orders[0].exit.stop, a.orders[0].exit.target, a.orders[1].limit, a.orders[2].price, a.guards[G].stop, a.guards[G].step, a.guards[G].high, a.alerts[0].price], [4000, 3500, null, 100, 9000, 4000, null, 4500, 4800]);
  assert.equal(Math.round(reservedCash(a) - 8000 - 100), 3);
});

test('a day started by commodities values shares at their last close', () => {
  const a = newAccount(1000);
  a.holdings = { 'TCS.NS': { qty: 1, cost: 100 }, [G]: { qty: 1, cost: 50 } };
  startDay(a, { 'TCS.NS': { symbol: 'TCS.NS', price: 110, prev: 90, time: at('09:01') - 86400e3 }, [G]: { symbol: G, price: 60, prev: 55, time: at('09:01') } }, at('09:01'));
  assert.equal(a.day.start, 1000 + 110 + 55);
});
