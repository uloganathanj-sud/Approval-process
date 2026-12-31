// Which of the 500 are strongest today, and how earlier picks turned out. No network and no clock.
import { istDate } from './engine.js';
const r2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const minute = (t) => Math.floor(((t + 5.5 * 3600e3) % 86400e3) / 60e3);
export const START = 585, LAST = 840; // picks are made from 09:45 to 14:00 IST
const SHORT = 50, KEEP = 10;

// The 50 that rose most on the day and stand above their average price of the day.
export function strongest(day) {
  return Object.entries(day).filter(([, d]) => d.prev > 0 && d.closes.length > 5).map(([symbol, d]) => {
    const price = d.closes.at(-1), avg = d.closes.reduce((a, b) => a + b, 0) / d.closes.length;
    return { symbol, price, chg: r2((price / d.prev - 1) * 100), overAvg: price > avg, time: d.time };
  }).sort((a, b) => b.chg - a.chg).slice(0, SHORT).filter((x) => x.overAvg && x.chg > 0);
}

// Of those, the ones in a long rise whose company also grew its sales and profit.
export function choose(list, found) {
  const mean = (c, n) => c.slice(-n).reduce((a, d) => a + d.c, 0) / n;
  return list.filter(({ symbol, price, time }) => {
    const f = found[symbol]?.company, c = (found[symbol]?.candles ?? []).filter((d) => istDate(d.t) < istDate(time));
    if (c.length < 200 || !f || !(f.profitBefore > 0 && f.profit > f.profitBefore && f.sales > f.salesBefore)) return false;
    return price > mean(c, 50) && mean(c, 50) > mean(c, 200);
  }).slice(0, KEEP).map(({ overAvg, ...x }) => ({ ...x, profitUp: r2((found[x.symbol].company.profit / found[x.symbol].company.profitBefore - 1) * 100) }));
}

// The first list of each day is kept and never changed, so the score cannot be flattered later.
export function keep(a, picks, now) {
  const day = istDate(now), m = minute(now);
  if (m < START || m > LAST || !picks.length || (a.picks ?? []).some((p) => p.day === day)) return false;
  a.picks = [...picks.map((p) => ({ day, at: now, symbol: p.symbol, price: p.price, end: null })), ...(a.picks ?? [])].slice(0, 600);
  return true;
}

export const unsettled = (a, now) => (a.picks ?? []).filter((p) => p.end == null && !p.lost && (p.day < istDate(now) || minute(now) >= 925));
// points: [time, open, high, low, close]. The result is the last price at or before about 15:15.
export function settle(p, points) {
  const own = points.filter((x) => istDate(x[0]) === p.day && minute(x[0]) <= 900);
  if (own.length) p.end = own.at(-1)[4]; else p.lost = true;
}
export function score(a) {
  const done = (a.picks ?? []).filter((p) => p.end != null), pct = done.map((p) => (p.end / p.price - 1) * 100 - 0.1);
  return { days: new Set(done.map((p) => p.day)).size, picks: done.length, wins: pct.filter((x) => x > 0).length, avgPct: done.length ? r2(pct.reduce((x, y) => x + y, 0) / done.length) : null };
}
