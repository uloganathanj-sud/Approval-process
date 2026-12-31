import test from 'node:test';
import assert from 'node:assert/strict';
import { sma, ema, rsi, bollinger, macd, stochastic, adx, supertrend, vwap, indicators } from '../indicators.js';
const near = (a, b, e = 0.01) => assert.ok(Math.abs(a - b) < e, `${a} is not ${b}`);
const D = 86400e3, bar = (c, i, v = 10) => [i * D, c, c + 1, c - 1, c, v];

test('averages, bands and RSI match worked examples', () => {
  assert.deepEqual(sma([1, 2, 3, 4], 2), [null, 1.5, 2.5, 3.5]);
  assert.deepEqual(ema([1, 2, 3, 4, 5], 3), [null, null, 2, 3, 4]);
  // Wilder's method on a widely published 14-day example: 70.46, then 66.25.
  const c = [44.3389, 44.0902, 44.1497, 43.6124, 44.3278, 44.8264, 45.0955, 45.4245, 45.8433, 46.0826, 45.8931, 46.0328, 45.614, 46.282, 46.282, 46.0028];
  const r = rsi(c);
  assert.equal(r[13], null); near(r[14], 70.53, 0.1); near(r[15], 66.32, 0.1);
  const [up, low] = bollinger([2, 4, 4, 4, 5, 5, 7, 9], 8); near(up.at(-1), 9); near(low.at(-1), 1);
});

test('trend indicators agree with a clear rise and a clear fall', () => {
  const up = Array.from({ length: 80 }, (_, i) => bar(100 + i * 2, i)), down = up.map((_, i) => bar(300 - i * 2, i));
  for (const [p, s] of [[up, 1], [down, -1]]) {
    const [line, dir] = supertrend(p), [x, plus, minus] = adx(p);
    assert.equal(dir.at(-1), s); assert.ok(s * (p.at(-1)[4] - line.at(-1)) > 0);
    assert.ok(x.at(-1) > 90 && s * (plus.at(-1) - minus.at(-1)) > 0);
    assert.ok(s * macd(p.map((d) => d[4]))[0].at(-1) > 0);
    assert.ok(s * (stochastic(p)[0].at(-1) - 50) > 40);
  }
  const turn = supertrend([...up, ...Array.from({ length: 20 }, (_, i) => bar(258 - i * 6, 80 + i))])[1];
  assert.deepEqual([turn[79], turn.at(-1)], [1, -1]);
});

test('VWAP weighs by volume and restarts each day', () => {
  const h = 3600e3, p = [[4 * h, 0, 10, 10, 10, 1], [5 * h, 0, 20, 20, 20, 3], [D + 4 * h, 0, 50, 50, 50, 1]];
  assert.deepEqual(vwap(p), [10, 17.5, 50]);
});

test('older candles fill the left edge without changing the length', () => {
  const p = Array.from({ length: 300 }, (_, i) => bar(100 + (i % 7), i, 0)), out = indicators(p.slice(280), p, false);
  assert.ok(Object.values(out).filter(Boolean).flat().every((v) => v.length === 20));
  assert.ok(out.sma200[0][0] != null && out.vol === null && out.vwap === null);
  assert.equal(indicators(p.slice(280), [], true).sma200[0].at(-1), null);
});
