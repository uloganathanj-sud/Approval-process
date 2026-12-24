import test from 'node:test';
import assert from 'node:assert/strict';
import { newAccount, placeOrder, matchPending, cancelOrder, summary, charges, isLive, reservedCash } from '../engine.js';

const OPEN = Date.parse('2026-12-23T11:00:00+05:30');
const S = 'TCS.NS';
const q = (price, time = OPEN) => ({ price, time });
const order = (o) => ({ symbol: S, side: 'BUY', type: 'MARKET', qty: 10, ...o });

test('buy then sell books profit after charges and conserves money', () => {
  const a = newAccount(100000);
  placeOrder(a, order(), q(1000), OPEN);
  assert.equal(a.cash, 100000 - 10000 - charges('BUY', 10000));
  placeOrder(a, order({ side: 'SELL', qty: 4 }), q(1100), OPEN);
  placeOrder(a, order({ side: 'SELL', qty: 6 }), q(1100), OPEN);
  assert.deepEqual(a.holdings, {});
  assert.ok(Math.abs(a.cash - 100000 - a.realized) < 0.011);
  assert.ok(a.realized > 950 && a.realized < 1000);
});

test('refuses overspending, short selling and bad quantities', () => {
  const a = newAccount(5000);
  assert.throws(() => placeOrder(a, order(), q(1000), OPEN), /Not enough cash/);
  assert.throws(() => placeOrder(a, order({ side: 'SELL' }), q(1000), OPEN), /Short selling/);
  for (const qty of [0, -1, 1.5, NaN, '5']) assert.throws(() => placeOrder(a, order({ qty }), q(1), OPEN), /whole number/);
  assert.throws(() => placeOrder(a, order({ type: 'LIMIT', limit: -5 }), q(1), OPEN), /limit price/);
  assert.equal(a.orders.length, 0);
});

test('limit order reserves cash, waits, then fills at the market price', () => {
  const a = newAccount(10100);
  const o = placeOrder(a, order({ type: 'LIMIT', limit: 1000 }), q(1050), OPEN);
  assert.equal(o.status, 'PENDING');
  assert.throws(() => placeOrder(a, order({ qty: 1 }), q(1050), OPEN), /Not enough cash/);
  assert.equal(matchPending(a, { [S]: q(1001) }, OPEN).length, 0);
  assert.equal(matchPending(a, { [S]: q(990) }, OPEN).length, 1);
  assert.equal(o.price, 990);
  assert.equal(reservedCash(a), 0);
});

test('waiting sell orders reserve shares and cancelling frees them', () => {
  const a = newAccount();
  placeOrder(a, order(), q(100), OPEN);
  const o = placeOrder(a, order({ side: 'SELL', type: 'LIMIT', limit: 120 }), q(100), OPEN);
  assert.throws(() => placeOrder(a, order({ side: 'SELL', qty: 1 }), q(100), OPEN), /0 shares free/);
  cancelOrder(a, o.id, OPEN);
  assert.throws(() => cancelOrder(a, o.id, OPEN), /not waiting/);
  assert.equal(placeOrder(a, order({ side: 'SELL' }), q(100), OPEN).status, 'FILLED');
});

test('nothing fills when the market is closed, on a weekend or on a holiday', () => {
  const evening = Date.parse('2026-12-23T18:00:00+05:30');
  const sunday = Date.parse('2026-12-20T11:00:00+05:30');
  assert.equal(isLive(q(1, OPEN), OPEN), true);
  assert.equal(isLive(q(1, evening), evening), false);
  assert.equal(isLive(q(1, sunday), sunday), false);
  assert.equal(isLive(q(1, OPEN - 86400e3), OPEN), false);
  const a = newAccount();
  assert.throws(() => placeOrder(a, order(), q(100, evening), evening), /closed/);
  assert.equal(placeOrder(a, order({ type: 'LIMIT', limit: 200 }), q(100, evening), evening).status, 'PENDING');
});

test('totals are withheld when a holding has no price', () => {
  const a = newAccount();
  placeOrder(a, order(), q(100), OPEN);
  assert.equal(summary(a, {}).equity, null);
  assert.equal(summary(a, { [S]: q(110) }).holdings[0].value, 1100);
});
