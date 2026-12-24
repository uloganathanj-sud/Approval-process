import test from 'node:test';
import assert from 'node:assert/strict';
import { parseOption, isOption, expiries, optionPrice, optionChart, chain, optionName } from '../options.js';
import { newAccount, placeOrder, expire, charges } from '../engine.js';
const NOW = Date.parse('2026-12-24T15:30:00+05:30'), S = 'NIFTY.261229.25300CE.FO';

test('names and expiry dates match what NSE lists', () => {
  assert.deepEqual(expiries('NIFTY', NOW), ['2026-12-29', '2027-01-05', '2027-01-12', '2027-01-19', '2027-01-25', '2027-02-02']);
  assert.deepEqual(expiries('BANKNIFTY', NOW), ['2026-12-29', '2027-01-25']);
  assert.equal(expiries('NIFTY', Date.parse('2026-12-29T16:00:00+05:30'))[0], '2027-01-05');
  assert.equal(optionName(parseOption(S)), 'NIFTY 25300 Call, 29 Dec');
  for (const bad of ['NIFTY.261229.25310CE.FO', 'NIFTY.261229.25300XX.FO', 'TCS.NS', '', null]) assert.equal(isOption(bad), false);
});

test('prices behave like options', () => {
  const p = (s, spot = 25280, vix = 12.65, t = NOW) => optionPrice(parseOption(s), spot, vix, t);
  assert.ok(p(S) > p(S.replace('25300', '25500')) && p(S, 25400) > p(S) && p(S, 25280, 20) > p(S));
  assert.ok(p(S.replace('CE', 'PE'), 25100) > p(S.replace('CE', 'PE')));
  assert.equal(p(S, 25400, 12, parseOption(S).ends), 100);
  assert.equal(p(S, 25200, 0, parseOption(S).ends), 0);
  // Call minus put equals the index above the strike, both valued today.
  const T = 5 / 365; assert.ok(Math.abs(p(S) - p(S.replace('CE', 'PE')) - (25280 - 25300 * Math.exp(-0.065 * T))) < 0.11);
  const c = chain('NIFTY', '2026-12-29', 25280, 12.65, NOW);
  assert.ok(c.rows.length === 21 && c.rows[10].strike === 25300 && c.rows.every((r) => isOption(r.call.symbol) && isOption(r.put.symbol)));
});

test('a falling index makes a put candle rise, with high above low', () => {
  const chart = optionChart(S.replace('CE', 'PE'), { quote: { price: 25100, prev: 25300, time: NOW }, points: [[NOW - 3e5, 25300, 25310, 25090, 25100, 5]] }, { quote: { price: 13, prev: 13 }, points: [] });
  const [, o, h, l, c] = chart.points[0];
  assert.ok(c > o && h >= c && l <= o && chart.quote.price > chart.quote.prev);
});

test('an ended option is settled once, without charges', () => {
  const t = Date.parse('2026-12-24T11:00:00+05:30'), a = newAccount(100000);
  const o = placeOrder(a, { symbol: S, side: 'BUY', type: 'MARKET', qty: 65 }, { symbol: S, price: 100, time: t }, t);
  assert.equal(o.fee, charges('BUY', 6500, S));
  const done = expire(a, S, 0, t);
  assert.deepEqual([done.fee, done.pnl, a.cash, a.realized], [0, -6500 - o.fee, 93500 - o.fee, -6500 - o.fee]);
  assert.equal(expire(a, S, 0, t), null);
});
