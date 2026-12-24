// Rule-based trend analysis on finished daily candles {t,o,h,l,c}. It gives a lean, not a forecast,
// so every result carries the record of the same rules on the same stock's past.
export const RULES = { fillDays: 5, holdDays: 20, minTrades: 8, costPct: 0.25 };
const r2 = (n) => Math.round(n * 100) / 100;
const fine = (n) => (n < 10 ? Math.round(n * 1e4) / 1e4 : r2(n)); // for prices

// Indicators for every day, each using only that day and earlier ones.
export function indicators(c) {
  const sum = [0];
  c.forEach((d, i) => sum.push(sum[i] + d.c));
  const sma = (i, n) => (i + 1 >= n ? (sum[i + 1] - sum[i + 1 - n]) / n : null);
  let gain = 0, loss = 0, atr = 0;
  return c.map((d, i) => {
    if (i > 0) {
      const p = c[i - 1].c, move = d.c - p, k = 1 / Math.min(i, 14);
      gain += (Math.max(move, 0) - gain) * k;
      loss += (Math.max(-move, 0) - loss) * k;
      atr += (Math.max(d.h - d.l, Math.abs(d.h - p), Math.abs(d.l - p)) - atr) * k;
    }
    return {
      sma50: sma(i, 50), sma200: sma(i, 200), atr,
      rsi: gain + loss === 0 ? 50 : (100 * gain) / (gain + loss),
      mom: i >= 20 ? (d.c / c[i - 20].c - 1) * 100 : null,
    };
  });
}

// Candlestick patterns on the last one or two candles.
export function patternAt(c, i) {
  if (i < 1) return null;
  const d = c[i], p = c[i - 1], body = Math.abs(d.c - d.o), size = d.h - d.l;
  const low = Math.min(d.o, d.c) - d.l, high = d.h - Math.max(d.o, d.c);
  if (p.c < p.o && d.c > d.o && d.o <= p.c && d.c >= p.o) return 'BULLISH_ENGULFING';
  if (p.c > p.o && d.c < d.o && d.o >= p.c && d.c <= p.o) return 'BEARISH_ENGULFING';
  if (size > 0 && body > 0 && low >= 2 * body && high <= body / 2) return 'HAMMER';
  if (size > 0 && body > 0 && high >= 2 * body && low <= body / 2) return 'SHOOTING_STAR';
  return null;
}
const BEARISH = ['BEARISH_ENGULFING', 'SHOOTING_STAR'], BULLISH = ['BULLISH_ENGULFING', 'HAMMER'];

// UP or DOWN needs all three trend checks to agree, the price not to be stretched already,
// and no candlestick pattern pointing the other way.
export function leanAt(c, ind, i) {
  const x = ind[i];
  if (x.sma200 == null) return 'UNCLEAR';
  const trend = Math.sign(c[i].c - x.sma50) + Math.sign(x.sma50 - x.sma200) + Math.sign(x.mom);
  if (trend === 3 && x.rsi <= 70 && !BEARISH.includes(patternAt(c, i))) return 'UP';
  if (trend === -3 && x.rsi >= 30 && !BULLISH.includes(patternAt(c, i))) return 'DOWN';
  return 'UNCLEAR';
}

export function planAt(c, ind, i) {
  const buy = c[i].c - 0.5 * ind[i].atr;
  return { buy: fine(buy), target: fine(buy + 3 * ind[i].atr), stop: fine(buy - 1.5 * ind[i].atr) };
}

// Plays one plan forward. Returns null if the buy price was never reached or history ends first.
export function playPlan(c, i, plan) {
  let e = i + 1;
  while (e <= i + RULES.fillDays && e < c.length && c[e].l > plan.buy) e++;
  if (e > i + RULES.fillDays || e >= c.length) return null;
  const entry = Math.min(c[e].o, plan.buy);
  const done = (exit, end) => ({ pct: (exit / entry - 1) * 100 - RULES.costPct, end, days: end - e });
  for (let d = e; d < c.length; d++) {
    // Daily candles hide the order of events, so the stop is assumed to come first.
    if (c[d].l <= plan.stop) return done(d === e ? Math.min(entry, plan.stop) : Math.min(c[d].o, plan.stop), d);
    if (d > e && c[d].h >= plan.target) return done(Math.max(c[d].o, plan.target), d);
    if (d - e >= RULES.holdDays) return done(c[d].c, d);
  }
  return null;
}

export function pastRecord(c, ind) {
  const pcts = [];
  let days = 0;
  let falls = 0, downs = 0;
  for (let i = 200; i < c.length - 1; i++) {
    if (leanAt(c, ind, i) !== 'UP') continue;
    const t = playPlan(c, i, planAt(c, ind, i));
    if (t) { pcts.push(t.pct); days += t.days; i = t.end; }
  }
  for (let i = 200; i + RULES.holdDays < c.length; i++) {
    if (leanAt(c, ind, i) !== 'DOWN') continue;
    downs++;
    if (c[i + RULES.holdDays].c < c[i].c) falls++;
    i += RULES.holdDays;
  }
  return {
    trades: pcts.length, wins: pcts.filter((p) => p > 0).length,
    avgPct: pcts.length ? r2(pcts.reduce((a, b) => a + b, 0) / pcts.length) : null,
    avgDays: pcts.length ? Math.round(days / pcts.length) : null, downs, falls,
  };
}

// Long-term view: total change, the worst fall from a peak, and how often a one-year hold gained.
export function longTerm(c) {
  const YEAR = 248;
  let peak = 0, worst = 0, up = 0, n = 0;
  c.forEach((d, i) => {
    peak = Math.max(peak, d.c);
    worst = Math.min(worst, d.c / peak - 1);
    if (i + YEAR < c.length) { n++; if (c[i + YEAR].c > d.c) up++; }
  });
  return { years: Math.round(c.length / YEAR), totalPct: r2((c.at(-1).c / c[0].c - 1) * 100), worstPct: r2(worst * 100), yearUpPct: n ? Math.round((up / n) * 100) : null };
}

// Company results only hold a buy back; they are not in the past record, which has no dated results.
const weak = (f) => f?.profit != null && (f.profit < 0 || (f.profitBefore != null && f.profit < f.profitBefore));

export function analyse(symbol, c, company = null) {
  if (c.length < 260) return { symbol, lean: 'UNCLEAR', verdict: 'NO_HISTORY' };
  const ind = indicators(c), i = c.length - 1, lean = leanAt(c, ind, i), past = pastRecord(c, ind);
  const worked = past.trades >= RULES.minTrades && past.avgPct > 0;
  return {
    symbol, lean, past, company, long: longTerm(c), pattern: patternAt(c, i), close: c[i].c, asOf: c[i].t,
    verdict: lean === 'UP' ? (weak(company) ? 'UP_WEAK' : worked ? 'BUY' : 'UP_UNPROVEN') : lean === 'DOWN' ? 'AVOID' : 'WAIT',
    plan: lean === 'UP' ? planAt(c, ind, i) : null,
    facts: { sma50: fine(ind[i].sma50), sma200: fine(ind[i].sma200), mom: r2(ind[i].mom), rsi: Math.round(ind[i].rsi) },
  };
}

// The rules' record over every stock scanned, which says more than any one stock's.
export function overall(list) {
  const t = { trades: 0, wins: 0, downs: 0, falls: 0 };
  let sum = 0;
  for (const { past } of list) if (past) {
    for (const k in t) t[k] += past[k];
    sum += (past.avgPct ?? 0) * past.trades;
  }
  return { ...t, avgPct: t.trades ? r2(sum / t.trades) : null };
}

const ORDER = ['BUY', 'UP_UNPROVEN', 'UP_WEAK', 'WAIT', 'AVOID', 'NO_HISTORY'];
export const rank = (list) => [...list].sort((a, b) =>
  ORDER.indexOf(a.verdict) - ORDER.indexOf(b.verdict) || (b.past?.avgPct ?? -99) - (a.past?.avgPct ?? -99));
