import test from 'node:test';
import assert from 'node:assert/strict';
import { newAccount, placeOrder, isLive, charges } from '../engine.js';
import { chartInRupees, candlesInRupees, isCommodity } from '../yahoo.js';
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

test('dollar prices become rupees with the rate of their own time', () => {
  const fx = { quote: { price: 90, prev: 80 }, points: [[10, 0, 0, 0, 80], [20, 0, 0, 0, 90]] };
  const c = chartInRupees({ quote: { price: 3110.34768, prev: 3110.34768, time: 25 }, points: [[5, 1, 1, 1, 1], [15, 311.034768, 311.034768, 311.034768, 311.034768], [25, 311.034768, 311.034768, 311.034768, 311.034768]] }, fx, G);
  assert.deepEqual([c.quote.price, c.quote.prev, c.quote.symbol], [9000, 8000, G]);
  assert.deepEqual([c.points[1][4], c.points[2][4]], [800, 900]);
  assert.equal(candlesInRupees([{ t: 25, o: 1, h: 2, l: 1, c: 2 }], [{ t: 10, c: 80 }, { t: 20, c: 90 }], 'CRUDEOIL.MC')[0].c, 180);
  assert.equal(isCommodity('toString'), false);
});

test('a day started by commodities values shares at their last close', () => {
  const a = newAccount(1000);
  a.holdings = { 'TCS.NS': { qty: 1, cost: 100 }, [G]: { qty: 1, cost: 50 } };
  startDay(a, { 'TCS.NS': { symbol: 'TCS.NS', price: 110, prev: 90, time: at('09:01') - 86400e3 }, [G]: { symbol: G, price: 60, prev: 55, time: at('09:01') } }, at('09:01'));
  assert.equal(a.day.start, 1000 + 110 + 55);
});
