import test from 'node:test';
import assert from 'node:assert/strict';
import { newAccount, placeOrder, matchPending } from '../engine.js';
import { newAuto, setAuto, answer, enter, manage, SLOTS } from '../auto.js';

const NOW = Date.parse('2026-12-23T11:00:00+05:30');
const q = (price, time = NOW) => ({ price, time });
const idea = (symbol, asOf = 1) => ({ symbol, asOf, verdict: 'BUY', plan: { buy: 100, target: 112, stop: 94 } });
const make = (budget = 50000, mode = 'FULL') => { const a = { ...newAccount(), auto: newAuto() }; setAuto(a, { mode, budget }, NOW); return a; };

test('stays inside its budget and slots, and takes each signal once', () => {
  const a = make(), ideas = Array.from({ length: 9 }, (_, i) => idea(`S${i}.NS`));
  const quotes = Object.fromEntries(ideas.map((i) => [i.symbol, q(105)]));
  assert.equal(enter(a, ideas, quotes, NOW), SLOTS);
  assert.ok(a.auto.trades.reduce((s, t) => s + t.qty * t.buy, 0) <= 50000);
  assert.equal(enter(a, ideas, quotes, NOW), 0);
});

for (const [price, reason] of [[93, 'STOP'], [113, 'TARGET']]) test(`sells at ${reason}`, () => {
  const a = make();
  enter(a, [idea('A.NS')], { 'A.NS': q(105) }, NOW);
  matchPending(a, { 'A.NS': q(99) }, NOW);
  manage(a, { 'A.NS': q(99) }, NOW);
  assert.equal(a.auto.trades[0].status, 'HELD');
  manage(a, { 'A.NS': q(price) }, NOW);
  assert.equal(a.auto.trades[0].reason, reason);
  assert.deepEqual(a.holdings, {});
  assert.equal(enter(a, [idea('A.NS')], { 'A.NS': q(105) }, NOW), 0);
  assert.equal(enter(a, [idea('A.NS', 2)], { 'A.NS': q(105) }, NOW), 1);
});

test('turning off cancels waiting buys but still protects held shares', () => {
  const a = make(), quotes = { 'A.NS': q(99), 'B.NS': q(105) };
  enter(a, [idea('A.NS'), idea('B.NS')], quotes, NOW);
  setAuto(a, { mode: 'OFF', budget: 50000 }, NOW);
  assert.equal(a.auto.trades.find((t) => t.symbol === 'B.NS').reason, 'TURNED_OFF');
  manage(a, { 'A.NS': q(90) }, NOW);
  assert.deepEqual(a.holdings, {});
  assert.equal(enter(a, [idea('C.NS')], { 'C.NS': q(105) }, NOW), 0);
});

test('leaves your own shares alone and copes when you sell its shares', () => {
  const a = make();
  placeOrder(a, { symbol: 'A.NS', side: 'BUY', type: 'MARKET', qty: 5 }, q(100), NOW);
  assert.equal(enter(a, [idea('A.NS')], { 'A.NS': q(99) }, NOW), 0);
  enter(a, [idea('B.NS')], { 'B.NS': q(99) }, NOW);
  manage(a, { 'B.NS': q(99) }, NOW);
  placeOrder(a, { symbol: 'B.NS', side: 'SELL', type: 'MARKET', qty: a.holdings['B.NS'].qty }, q(99), NOW);
  manage(a, { 'B.NS': q(90) }, NOW);
  assert.equal(a.auto.trades[0].reason, 'SOLD_BY_YOU');
});

test('does nothing on stale prices; gives up on old unfilled buys', () => {
  const a = make();
  assert.equal(enter(a, [idea('A.NS')], { 'A.NS': q(105, NOW - 3600e3) }, NOW), 0);
  enter(a, [idea('A.NS')], { 'A.NS': q(105) }, NOW);
  manage(a, {}, NOW + 8 * 86400e3);
  assert.equal(a.auto.trades[0].reason, 'NOT_REACHED');
});

test('confirm mode buys nothing until you say yes', () => {
  const a = make(50000, 'CONFIRM'), quotes = { 'A.NS': q(99), 'B.NS': q(99) };
  assert.equal(enter(a, [idea('A.NS'), idea('B.NS')], quotes, NOW), 2);
  assert.equal(a.orders.length, 0);
  const id = (s) => a.auto.trades.find((t) => t.symbol === s).id;
  answer(a, id('A.NS'), true, q(99), NOW);
  answer(a, id('B.NS'), false, null, NOW);
  assert.deepEqual(Object.keys(a.holdings), ['A.NS']);
  assert.throws(() => answer(a, id('B.NS'), true, q(99), NOW), /no longer open/);
  manage(a, { 'A.NS': q(99) }, NOW);
  manage(a, { 'A.NS': q(113) }, NOW);
  assert.deepEqual(a.holdings, {});
});

test('unanswered suggestions expire', () => {
  const a = make(50000, 'CONFIRM');
  enter(a, [idea('A.NS')], { 'A.NS': q(99) }, NOW);
  manage(a, {}, NOW + 25 * 3600e3);
  assert.equal(a.auto.trades[0].reason, 'NOT_ANSWERED');
});
