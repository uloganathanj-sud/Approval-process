import test from 'node:test';
import assert from 'node:assert/strict';
import { companyScore, prepare, trendScore, indicatorScore, scores } from '../scores.js';
import { readCompany, readCandles, bringUp, moving, dayKey, inTens, chartPath, readChart } from '../yahoo.js';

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

test("today's candle joins only when asked for, and follows the latest price", () => {
  const now = Date.now(), at = (h) => Math.floor((now + 5.5 * 3600e3) / 86400e3) * 86400e3 - 5.5 * 3600e3 + h * 3600e3;
  // Yesterday, then today listed twice: from the open and at the latest price.
  const t = [at(9.25) - 86400e3, at(9.25), at(11)], body = { chart: { result: [{ timestamp: t.map((x) => x / 1000), indicators: { quote: [{ open: [10, 11, 12], high: [12, 13, 14], low: [9, 10.5, 11.5], close: [11, 12, 13] }] } }] } };
  const c = readCandles(body, 'GC=F', true);
  assert.equal(readCandles(body, 'GC=F').length, 1);
  assert.deepEqual(c.at(-1), { t: at(11), o: 11, h: 14, l: 10.5, c: 13 }); assert.equal(c.length, 2);
  assert.deepEqual(bringUp(c, { time: at(12), closes: [12, 15, 9] }).at(-1), { t: at(12), o: 11, h: 15, l: 9, c: 9 });
  assert.equal(bringUp(c, { time: at(12) - 86400e3, closes: [1] }), c); // an earlier day's prices change nothing
  assert.deepEqual(bringUp(c.slice(0, 1), { time: at(12), closes: [12, 15, 9] }).at(-1), { t: at(12), o: 12, h: 15, l: 9, c: 9 }); // today's candle was missing
  assert.ok(moving(c, at(11)) && !moving(c, at(16)) && !moving(c.slice(0, 1), at(11)));
  assert.notEqual(dayKey(at(15)), dayKey(at(16)));
});

test('ten-minute candles are pairs of five, counted from the 9:15 opening', () => {
  const t = Date.parse('2026-12-24T09:15:00+05:30'), p = [0, 5, 10].map((m, i) => [t + m * 60e3, 10 + i, 20 + i, 5 - i, 11 + i, 100]);
  assert.deepEqual(inTens(p, '^NSEI'), [[t, 10, 21, 4, 12, 200], [t + 600e3, 12, 22, 3, 13, 100]]);
  assert.match(chartPath('TCS.NS', '1d@10m'), /range=1d&interval=5m$/); assert.match(chartPath('TCS.NS', '1mo@15m+'), /range=60d&interval=15m$/);
  assert.throws(() => chartPath('TCS.NS', '5y@1m')); assert.throws(() => chartPath('TCS.NS', '1d@7m'));
});

test('an index uses the close its percentage is based on, a stock keeps the one given', () => {
  const body = { chart: { result: [{ meta: { regularMarketPrice: 25280.4, regularMarketTime: 1, previousClose: 25562.6, regularMarketChangePercent: -0.962 } }] } };
  assert.ok(Math.abs(readChart(body, '^NSEI', '1d').quote.prev - 25526) < 0.1);
  assert.equal(readChart(body, 'TCS.NS', '1d').quote.prev, 25562.6);
});
