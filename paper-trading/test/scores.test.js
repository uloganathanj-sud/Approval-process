import test from 'node:test';
import assert from 'node:assert/strict';
import { companyScore, prepare, trendScore, indicatorScore, scores } from '../scores.js';
import { readCompany } from '../yahoo.js';

const wave = (drift, n = 500) => Array.from({ length: n }, (_, i) => { const c = 500 * Math.exp(drift * i) * (1 + 0.02 * Math.sin(i / 4)); return { t: i * 86400e3, o: c, h: c * 1.01, l: c * 0.99, c }; });
const firm = { profit: 20, profitBefore: 10, sales: 100, salesBefore: 80, quarter: 5, quarterBefore: 4, equity: 100, debt: 10, cash: 25, pe: 15, lender: false };

test('a strong company scores 100 and a weak one 0, with a reason for each check', () => {
  const good = companyScore(firm), bad = companyScore({ ...firm, profit: -5, sales: 50, quarter: 1, debt: 300, pe: -4 });
  assert.equal(good.pct, 100); assert.equal(good.items.length, 8);
  assert.equal(bad.pct, 0); assert.equal(bad.items.length, 7); // cash against profit means nothing in a loss
});
test('missing figures are left out, never guessed', () => {
  assert.equal(companyScore(null), null);
  assert.equal(companyScore({ profit: 5, profitBefore: null }), null);
  assert.deepEqual(companyScore({ ...firm, lender: true }).items.map((x) => x[0]).filter((k) => k === 'debt' || k === 'cash'), []);
});
test('price scores follow the trend', () => {
  const up = scores(wave(0.003), null), down = scores(wave(-0.003), null);
  assert.ok(up.trend.pct >= 80 && down.trend.pct <= 20, `${up.trend.pct} ${down.trend.pct}`);
  assert.equal(up.company, null);
  assert.equal(up.trend.past.length, 3);
});
test('later candles never change an earlier score', () => {
  const all = wave(0.001), a = prepare(all), b = prepare(all.slice(0, 400));
  for (let i = 250; i < 400; i += 7) { assert.deepEqual(trendScore(a, i), trendScore(b, i)); assert.deepEqual(indicatorScore(a, i), indicatorScore(b, i)); }
});
test('too little history gives no price score', () => {
  const s = scores(wave(0.001, 40), firm);
  assert.equal(s.trend, null); assert.equal(s.indicators, null); assert.equal(s.company.pct, 100);
  assert.equal(scores([], null).asOf, null);
});
test('company figures are matched by date', () => {
  const row = (type, list) => ({ meta: { type: [type] }, [type]: list.map(([asOfDate, raw]) => ({ asOfDate, currencyCode: 'INR', reportedValue: { raw } })) });
  const f = readCompany({ timeseries: { result: [row('annualNetIncome', [['2025-03-31', 1], ['2026-03-31', 2]]), row('annualTotalDebt', [['2025-03-31', 9]]),
    row('quarterlyNetIncome', [['2025-06-30', 3], ['2025-12-31', 4], ['2026-06-30', 6]])] } });
  assert.deepEqual([f.debt, f.quarter, f.quarterBefore, f.lender], [null, 6, 3, true]);
});
