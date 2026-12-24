// Three scores for one stock: company results, price trend, and chart indicators. Each is the share of simple
// checks that look good, with the checks themselves as the reasons. A score is not a chance of profit;
// RECORD holds what really followed each level of score in the past.
import { ema, sma, rsi, bollinger, macd, stochastic, adx, supertrend } from './indicators.js';
import { patternAt } from './analysis.js';
const GOOD = 1, MIXED = 0.5, BAD = 0;
const yes = (x) => (x ? GOOD : BAD);
const r2 = (n) => Math.round(n * 100) / 100;

// checks: [name, GOOD | MIXED | BAD | null when unknown, numbers shown with the reason...]
function total(checks) {
  const items = checks.filter((x) => x[1] != null).map(([k, v, ...n]) => [k, v, ...n.map((x) => (typeof x === 'number' ? r2(x) : x))]);
  return items.length < 4 ? null : { pct: Math.round((items.reduce((a, x) => a + x[1], 0) / items.length) * 100), items };
}

export function companyScore(f) {
  if (!f) return null;
  const grew = (a, b) => (a == null || !(b > 0) ? null : (a / b - 1) * 100);
  const profit = grew(f.profit, f.profitBefore), sales = grew(f.sales, f.salesBefore), quarter = grew(f.quarter, f.quarterBefore);
  const roe = f.equity > 0 ? (f.profit / f.equity) * 100 : null, debt = !f.lender && f.equity > 0 && f.debt != null ? f.debt / f.equity : null;
  return total([
    ['profit', yes(f.profit > 0), f.profit / 1e7],
    ['profitUp', profit == null ? null : yes(profit > 0), profit],
    ['salesUp', sales == null ? null : yes(sales > 0), sales],
    ['quarterUp', quarter == null ? null : yes(quarter > 0), quarter],
    ['roe', roe == null ? null : roe >= 15 ? GOOD : roe >= 8 ? MIXED : BAD, roe],
    ['debt', debt == null ? null : debt <= 0.5 ? GOOD : debt <= 1 ? MIXED : BAD, debt],
    ['cash', f.lender || f.cash == null || !(f.profit > 0) ? null : f.cash >= f.profit ? GOOD : f.cash > 0 ? MIXED : BAD, (f.cash / f.profit) * 100],
    ['pe', f.pe == null ? null : f.pe > 0 && f.pe <= 25 ? GOOD : f.pe > 0 && f.pe <= 50 ? MIXED : BAD, f.pe],
  ]);
}

// Everything the two price scores need, for every day, each day using only that day and earlier ones.
export function prepare(c) {
  const p = c.map((d) => [d.t, d.o, d.h, d.l, d.c, 0]), x = c.map((d) => d.c);
  return { c, x, s20: sma(x, 20), s50: sma(x, 50), s200: sma(x, 200), e9: ema(x, 9), e21: ema(x, 21), rsi: rsi(x), bb: bollinger(x), macd: macd(x), st: supertrend(p), k: stochastic(p), adx: adx(p) };
}

export function trendScore(p, i) {
  const { c, x, s50, s200 } = p, away = (a, b) => (a / b - 1) * 100;
  const low = (from, to) => Math.min(...c.slice(from, to).map((d) => d.l));
  const top = i >= 200 ? Math.max(...c.slice(Math.max(0, i - 249), i + 1).map((d) => d.h)) : null, off = top && away(x[i], top);
  const lows = i >= 39 ? [low(i - 19, i + 1), low(i - 39, i - 19)] : null, pattern = patternAt(c, i);
  return total([
    ['over50', s50[i] == null ? null : yes(x[i] > s50[i]), s50[i] && away(x[i], s50[i])],
    ['over200', s200[i] == null ? null : yes(x[i] > s200[i]), s200[i] && away(x[i], s200[i])],
    ['cross', s200[i] == null ? null : yes(s50[i] > s200[i])],
    ['month', i < 20 ? null : yes(x[i] > x[i - 20]), i >= 20 && away(x[i], x[i - 20])],
    ['half', i < 120 ? null : yes(x[i] > x[i - 120]), i >= 120 && away(x[i], x[i - 120])],
    ['high', off == null ? null : off >= -10 ? GOOD : off >= -25 ? MIXED : BAD, off],
    ['lows', lows && yes(lows[0] > lows[1]), ...(lows ?? [])],
    ['candle', pattern && yes(pattern === 'BULLISH_ENGULFING' || pattern === 'HAMMER'), pattern],
  ]);
}

export function indicatorScore(p, i) {
  const { x, s20, e9, e21 } = p, r = p.rsi[i], [line, signal] = p.macd, [k, d] = p.k, [a, plus, minus] = p.adx, [top] = p.bb;
  return total([
    ['rsi', r == null ? null : r > 70 ? MIXED : r >= 50 ? GOOD : r >= 40 ? MIXED : BAD, r],
    ['macd', signal[i] == null ? null : yes(line[i] > signal[i]), line[i], signal[i]],
    ['ema', e21[i] == null ? null : yes(e9[i] > e21[i]), e9[i], e21[i]],
    ['supertrend', p.st[1][i] == null ? null : yes(p.st[1][i] > 0), p.st[0][i]],
    ['bollinger', s20[i] == null ? null : x[i] > top[i] ? MIXED : yes(x[i] > s20[i]), s20[i], top[i]],
    ['stochastic', d[i] == null ? null : k[i] > 80 ? MIXED : yes(k[i] > d[i]), k[i], d[i]],
    ['adx', a[i] == null ? null : a[i] < 20 ? MIXED : yes(plus[i] > minus[i]), a[i], plus[i], minus[i]],
  ]);
}

export const level = (pct) => (pct >= 80 ? 3 : pct >= 60 ? 2 : pct >= 40 ? 1 : 0);
// [times seen, % that ended in profit, average %] for scores under 40, 40-59, 60-79, 80 and over, then all of them.
// Measured weekly on today's Nifty 500: bought at the next opening price and sold at +10%, -10% or after 30 trading days,
// less 0.25% costs. Price scores from Dec 2017, company scores from July 2024 (results counted 60 to 90 days after the period ended).
const RECORD = {
  company: [[2264, 46, -0.73], [7655, 48, -0.27], [16169, 47, -0.43], [26920, 48, -0.41], [53008, 48, -0.41]],
  trend: [[60827, 52, 0.3], [30386, 53, 0.48], [28476, 53, 0.49], [54936, 54, 0.76], [174625, 53, 0.51]],
  indicators: [[65352, 52, 0.35], [25324, 53, 0.61], [38925, 54, 0.67], [45024, 53, 0.53], [174625, 53, 0.51]],
};

export function scores(candles, company) {
  const c = candles.slice(-450), i = c.length - 1, p = c.length > 60 ? prepare(c) : null;
  const with_ = (key, s) => s && { ...s, past: RECORD[key][level(s.pct)], any: RECORD[key][4] };
  return { asOf: c[i]?.t ?? null, company: with_('company', companyScore(company)), trend: p && with_('trend', trendScore(p, i)), indicators: p && with_('indicators', indicatorScore(p, i)) };
}
