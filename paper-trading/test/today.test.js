import test from 'node:test';
import assert from 'node:assert/strict';
import { strongest, choose, keep, unsettled, settle, score } from '../today.js';
import { NIFTY500 } from '../nifty500.js';
import { TOP1000 } from '../top1000.js';
import { isStock, readSpark, inTwenties } from '../yahoo.js';
const at = (d, t) => Date.parse(`2026-12-${d}T${t}:00+05:30`);

test('the list holds 500 distinct NSE symbols in groups of at most 20', () => {
  assert.ok(NIFTY500.length >= 499 && new Set(NIFTY500).size === NIFTY500.length && NIFTY500.every(isStock));
  assert.deepEqual([inTwenties(NIFTY500).flat().length, Math.max(...inTwenties(NIFTY500).map((g) => g.length))], [NIFTY500.length, 20]);
});

test('picks rising stocks above the day average with an uptrend and growing company', () => {
  const day = { A: { prev: 100, closes: [101, 102, 103, 104, 105, 106], time: at(23, '10:15') }, B: { prev: 100, closes: [110, 109, 108, 107, 106, 105], time: at(23, '10:15') } };
  const s = strongest({ ...day, C: { ...day.A } });
  assert.deepEqual(s.map((x) => x.symbol), ['A', 'C']);
  // The candle of the day itself must not be used.
  const candles = [...Array.from({ length: 250 }, (_, i) => ({ t: at(22, '09:15') - (249 - i) * 86400e3, c: 50 + i * 0.2 })), { t: at(23, '09:15'), c: 1e6 }];
  const good = { profit: 2, profitBefore: 1, sales: 2, salesBefore: 1 };
  assert.deepEqual(choose(s, { A: { candles, company: good }, C: { candles, company: { ...good, profit: 0.5 } } }).map((x) => x.symbol), ['A']);
});

test('keeps one list a day, unchanged, and scores it after the close', () => {
  const a = {}, p = (symbol, price) => [{ symbol, price }];
  assert.equal(keep(a, p('A', 100), at(23, '09:30')), false);
  assert.equal(keep(a, p('A', 100), at(23, '10:15')), true);
  assert.equal(keep(a, p('B', 100), at(23, '11:00')), false);
  assert.equal(unsettled(a, at(23, '15:00')).length, 0);
  assert.equal(unsettled(a, at(23, '15:30')).length, 1);
  settle(a.picks[0], [[at(22, '15:00'), 0, 0, 0, 1], [at(23, '15:00'), 0, 0, 0, 102], [at(23, '15:15'), 0, 0, 0, 90]]);
  assert.deepEqual(score(a), { days: 1, picks: 1, wins: 1, avgPct: 1.9 });
});

test('reads a batch answer with gaps', () => {
  assert.deepEqual(readSpark({ A: { timestamp: [1, 2], close: [5, null], previousClose: 4 }, B: { timestamp: null } }), { A: { prev: 4, closes: [5], time: 1000 } });
});

test('the list of large companies is whole', () => {
  assert.ok(TOP1000.length === 1000 && new Set(TOP1000).size === 1000 && TOP1000.every(isStock));
});
