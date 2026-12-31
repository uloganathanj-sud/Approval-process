import test from 'node:test';
import assert from 'node:assert/strict';
import { analyse, indicators, leanAt, planAt, playPlan, rank } from '../analysis.js';

const series = (n, f) => Array.from({ length: n }, (_, i) => { const c = f(i); return { t: i, o: c, h: c * 1.01, l: c * 0.99, c }; });
const wave = (drift) => series(900, (i) => 500 * Math.exp(drift * i) * (1 + 0.03 * Math.sin(i / 4)));

test('leans follow the trend and only an up lean gets a plan', () => {
  const up = analyse('A', wave(0.001)), down = analyse('B', wave(-0.001));
  assert.notEqual(up.lean, 'DOWN'); assert.notEqual(down.lean, 'UP');
  assert.ok(up.past.trades > 0 && down.past.downs > 0);
  for (const a of [up, down]) assert.equal(a.plan !== null, a.lean === 'UP');
});

test('no opinion without enough history', () => {
  assert.equal(analyse('A', wave(0.001).slice(0, 200)).verdict, 'NO_HISTORY');
});

test('past signals do not change when later candles arrive', () => {
  const all = wave(0.001), cut = all.slice(0, 600), a = indicators(all), b = indicators(cut);
  for (let i = 200; i < 600; i++) {
    assert.equal(leanAt(all, a, i), leanAt(cut, b, i));
    assert.deepEqual(planAt(all, a, i), planAt(cut, b, i));
  }
});

test('plans play out at target, stop, or not at all', () => {
  const plan = { buy: 98, target: 104, stop: 95 };
  const d = (o, h, l, c) => ({ o, h, l, c });
  const s = d(100, 100, 100, 100);
  const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-9, `${x} vs ${y}`);
  near(playPlan([s, d(99, 99, 98, 99), d(100, 105, 99, 104)], 0, plan).pct, (104 / 98 - 1) * 100 - 0.25);
  near(playPlan([s, d(99, 99, 98, 99), d(100, 105, 94, 104)], 0, plan).pct, (95 / 98 - 1) * 100 - 0.25);
  near(playPlan([s, d(99, 99, 98, 99), d(90, 91, 89, 90)], 0, plan).pct, (90 / 98 - 1) * 100 - 0.25);
  assert.equal(playPlan([s, ...Array(6).fill(d(100, 101, 99, 100))], 0, plan), null);
  assert.equal(playPlan([s, d(99, 99, 98, 99)], 0, plan), null);
});

test('ranking puts proven ideas first', () => {
  const x = (verdict, avgPct) => ({ verdict, past: { avgPct } });
  assert.deepEqual(rank([x('AVOID', 9), x('BUY', 1), x('UP_UNPROVEN', 5), x('BUY', 2)]).map((r) => r.verdict + r.past.avgPct), ['BUY2', 'BUY1', 'UP_UNPROVEN5', 'AVOID9']);
});
