import test from 'node:test';
import assert from 'node:assert/strict';
import { newAccount, placeOrder, matchPending, journal } from '../engine.js';
import { newAuto, setAuto, enter, manage } from '../auto.js';
import { newGuard, ratchet, readExit, setExit, startExits, runGuards, addAlert, runAlerts, startDay, checkDay } from '../protect.js';
import { playExit, backtest } from '../backtest.js';

const NOW = Date.parse('2026-12-23T11:00:00+05:30'), S = 'A.NS';
const q = (price, time = NOW, prev = 100) => ({ price, time, prev });
const at = (p, t = NOW) => ({ [S]: q(p, t) });
const EXIT = { stop: 90, target: 120, step: 5, move: 5 };
const make = () => ({ ...newAccount(), auto: newAuto() });
const held = (exit = EXIT) => {
  const a = make(), o = placeOrder(a, { symbol: S, side: 'BUY', type: 'MARKET', qty: 10 }, q(100), NOW);
  o.exit = readExit(exit, 100); startExits(a); return a;
};

test('stop climbs 5 for every 5 and never comes down', () => {
  const g = newGuard(EXIT, 100), seen = [];
  for (const p of [104, 105, 109, 110, 103, 116]) { ratchet(g, p); seen.push(g.stop); }
  assert.deepEqual(seen, [90, 95, 95, 100, 100, 105]);
});

test('a faster trail stays one step below the level reached', () => {
  const g = newGuard({ ...EXIT, move: 10 }, 100), seen = [];
  for (const p of [105, 110, 115]) { ratchet(g, p); assert.ok(g.stop < p); seen.push(g.stop); }
  assert.deepEqual(seen, [100, 105, 110]);
});

test('sells on the raised stop, keeping the gain', () => {
  const a = held();
  for (const p of [105, 110, 115]) runGuards(a, at(p), NOW);
  assert.equal(a.guards[S].stop, 105);
  runGuards(a, at(104.9), NOW);
  assert.deepEqual(a.holdings, {}); assert.deepEqual(a.guards, {});
  assert.equal(a.orders[0].reason, 'TRAIL');
  assert.ok(a.realized > 0);
  assert.equal(journal(a).wins, 1);
});

test('plain stop, target, and waiting sell orders giving way', () => {
  for (const [p, r] of [[90, 'STOP'], [120, 'TARGET']]) {
    const a = held();
    placeOrder(a, { symbol: S, side: 'SELL', type: 'LIMIT', limit: 150, qty: 10 }, q(100), NOW);
    runGuards(a, at(p), NOW);
    assert.equal(a.orders[0].reason, r); assert.deepEqual(a.holdings, {});
  }
});

test('nothing sells on stale prices', () => {
  const a = held(); runGuards(a, at(50, NOW - 3600e3), NOW);
  assert.equal(a.holdings[S].qty, 10);
});

test('exits wait for a limit order to fill', () => {
  const a = make(), o = placeOrder(a, { symbol: S, side: 'BUY', type: 'LIMIT', limit: 100, qty: 1 }, q(110), NOW);
  o.exit = readExit(EXIT, 100); startExits(a);
  assert.deepEqual(a.guards, {});
  matchPending(a, at(99), NOW); startExits(a);
  assert.equal(a.guards[S].base, 99);
});

test('editing by hand: validation, target-only change keeps the trail', () => {
  const a = held(); runGuards(a, at(110), NOW);
  assert.throws(() => setExit(a, S, { stop: 111 }, 110), /below/);
  assert.throws(() => setExit(a, S, { target: 109 }, 110), /above/);
  assert.throws(() => setExit(a, S, { stop: 100, step: 5 }, 110), /both/);
  setExit(a, S, { ...EXIT, stop: 100, target: 130 }, 110);
  assert.equal(a.guards[S].base, 100);
  setExit(a, S, { ...EXIT, stop: 108, target: 130 }, 110);
  assert.equal(a.guards[S].base, 110); assert.equal(a.guards[S].stop, 108);
  setExit(a, S, {}, 110); assert.deepEqual(a.guards, {});
});

test('alerts fire once in the right direction', () => {
  const a = make(); addAlert(a, S, 105, q(100)); addAlert(a, S, 95, q(100));
  assert.equal(runAlerts(a, at(100), NOW), false);
  runAlerts(a, at(106), NOW); runAlerts(a, at(107), NOW);
  assert.equal(a.events.length, 1);
});

test('daily loss limit blocks buying until the next day but allows selling', () => {
  const a = held(null); a.dailyLimit = 100;
  startDay(a, at(100), NOW);
  assert.equal(checkDay(a, a.cash + 950, NOW), false);
  placeOrder(a, { symbol: 'B.NS', side: 'BUY', type: 'LIMIT', limit: 10, qty: 1 }, q(20), NOW);
  assert.equal(checkDay(a, a.cash + 850, NOW), true);
  assert.equal(a.orders[0].status, 'CANCELLED');
  assert.throws(() => placeOrder(a, { symbol: S, side: 'BUY', type: 'MARKET', qty: 1 }, q(85), NOW), /Daily loss/);
  placeOrder(a, { symbol: S, side: 'SELL', type: 'MARKET', qty: 10 }, q(85), NOW);
  const next = NOW + 86400e3;
  placeOrder(a, { symbol: S, side: 'BUY', type: 'MARKET', qty: 1 }, q(85, next), next);
});

test('auto trades can trail too', () => {
  const a = make(); setAuto(a, { mode: 'FULL', budget: 50000, trail: true }, NOW);
  enter(a, [{ symbol: S, asOf: 1, verdict: 'BUY', plan: { buy: 100, target: 130, stop: 90 } }], at(100), NOW);
  manage(a, at(100), NOW); manage(a, at(116), NOW);
  assert.equal(a.auto.trades[0].stop, 105);
  manage(a, at(104), NOW);
  assert.equal(a.auto.trades[0].reason, 'TRAIL');
});

test('backtest exits', () => {
  const d = (o, h, l, c) => ({ t: 0, o, h, l, c }), e = { stop: 10, target: 20, step: 5, move: 5 };
  const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-6, `${x} vs ${y}`);
  near(playExit([d(100, 112, 99, 111), d(108, 109, 99, 100)], 0, e).pct, -0.25);
  near(playExit([d(100, 101, 99, 100), d(80, 85, 80, 85)], 0, e).pct, -20.25);
  near(playExit([d(100, 101, 99, 100), d(110, 121, 109, 120)], 0, e).pct, 19.75);
  near(playExit([d(100, 116, 99, 101)], 0, e).pct, 4.75);
  const c = Array.from({ length: 600 }, (_, i) => { const p = 100 * Math.exp(i / 1000); return d(p, p * 1.01, p * 0.99, p); });
  const r = backtest(c, { entry: 'ALWAYS', ...e });
  assert.ok(r.fixed.trades > 0 && r.fixed.winPct === 100 && r.holdPct > 0);
});

test('a commodity exit typed in rupees keeps the trail when only the target changes', () => {
  const k = 2.984, a = { holdings: { 'GOLD.MC': { qty: 1 } }, guards: { 'GOLD.MC': { stop: 3285.18, target: 4000, step: 182.51, move: 182.51, start: 3200, base: 3700, high: 3710 } }, auto: { trades: [] } };
  const back = (n) => Math.round(n * k * 100) / 100 / k;
  setExit(a, 'GOLD.MC', { stop: back(3285.18), step: back(182.51), move: back(182.51), target: 4100 }, 3650, k);
  assert.equal(a.guards['GOLD.MC'].base, 3700); assert.equal(a.guards['GOLD.MC'].target, 4100);
  setExit(a, 'GOLD.MC', { stop: 3400, step: 182.51, move: 182.51, target: 4100 }, 3650, k);
  assert.equal(a.guards['GOLD.MC'].stop, 3400); assert.equal(a.guards['GOLD.MC'].base, 3650);
});
