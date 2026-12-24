// Nifty and Bank Nifty options, bought only. There is no free feed of option prices, so these are worked
// out (Black-Scholes) from the live index and India VIX. No network and no clock.
export const ROOTS = {
  NIFTY: { index: '^NSEI', lot: 65, step: 50, weekly: true, fit: [0.8188, -0.1, 0.0792, 0.2618, 0.0808, 0.1631] },
  BANKNIFTY: { index: '^NSEBANK', lot: 30, step: 100, weekly: false, fit: [0.985, -0.1086, 0.0726, 0.162, 0.0784, 0.2124] },
};
export const VIX = '^INDIAVIX';
const DAY = 86400e3, RATE = 0.065;
const HOLIDAYS = ['2026-12-25', '2027-01-26']; // add NSE's list for later in 2027 when it is out; a contract that would end on a holiday ends the trading day before
const iso = (t) => new Date(t).toISOString().slice(0, 10);

// Example: NIFTY.261229.25300CE.FO. Ends at 15:30 IST on 29 Dec 2026.
export function parseOption(s) {
  const m = /^(NIFTY|BANKNIFTY)\.(\d\d)(\d\d)(\d\d)\.(\d{4,6})(CE|PE)\.FO$/.exec(s);
  if (!m) return null;
  const day = `20${m[2]}-${m[3]}-${m[4]}`, ends = Date.parse(`${day}T15:30:00+05:30`), strike = Number(m[5]), root = ROOTS[m[1]];
  return Number.isFinite(ends) && strike % root.step === 0 ? { root: m[1], ...root, day, ends, strike, call: m[6] === 'CE' } : null;
}
export const isOption = (s) => typeof s === 'string' && parseOption(s) !== null;
export const optionSymbol = (root, day, strike, call) => `${root}.${day.slice(2).replace(/-/g, '')}.${strike}${call ? 'CE' : 'PE'}.FO`;

// Tuesdays for Nifty, the month's last Tuesday for Bank Nifty; those within about 40 days.
export function expiries(name, now) {
  const out = [];
  for (let t = Date.parse(`${iso(now + 5.5 * 3600e3)}T00:00:00Z`), i = 0; i <= 41; i++, t += DAY) {
    if (new Date(t).getUTCDay() !== 2) continue;
    if (!ROOTS[name].weekly && new Date(t + 7 * DAY).getUTCMonth() === new Date(t).getUTCMonth()) continue;
    let e = t;
    while (HOLIDAYS.includes(iso(e)) || [0, 6].includes(new Date(e).getUTCDay())) e -= DAY;
    if (Date.parse(`${iso(e)}T15:30:00+05:30`) > now) out.push(iso(e));
  }
  return out;
}

// Trading days left, counting the unfinished part of today.
function sessions(now, ends) {
  const open = (t) => ![0, 6].includes(new Date(t).getUTCDay()) && !HOLIDAYS.includes(iso(t));
  const today = Date.parse(`${iso(now + 5.5 * 3600e3)}T00:00:00Z`), close = today + 10 * 3600e3;
  let n = open(today) ? Math.max(0, Math.min(1, (close - now) / (375 * 60e3))) : 0;
  for (let t = today + DAY; t < ends; t += DAY) if (open(t)) n++;
  return n;
}
const normal = (x) => {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const tail = Math.exp((-x * x) / 2) * 0.3989422804 * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return x > 0 ? 1 - tail : tail;
};
// The volatility is VIX adjusted for strike and time; fitted to NSE closing prices, Dec 2025 to Aug 2026.
export function optionPrice(o, spot, vix, now) {
  const worth = Math.max(o.call ? spot - o.strike : o.strike - spot, 0), days = (o.ends - now) / DAY;
  if (days <= 0) return Math.round(worth * 100) / 100;
  // A day without trading counts for much less than a trading day.
  const td = Math.max(sessions(now, o.ends), 0.01), T = (td + 0.3 * Math.max(0, days - td)) / (252 + 0.3 * 113), Y = (RATE * days) / 365;
  const v = vix / 100, q = 1 / Math.sqrt(Math.max(td, 0.5)), z = Math.max(-3, Math.min(3, Math.log(o.strike / spot) / (v * Math.sqrt(T))));
  const f = o.fit, s = v * Math.max(0.4, Math.min(3, f[0] + f[1] * z + f[2] * z * z + f[3] * q + f[4] * z * q + f[5] * Math.log(v / 0.13)));
  const F = spot * Math.exp(Y), sd = s * Math.sqrt(T), d1 = Math.log(F / o.strike) / sd + sd / 2, d2 = d1 - sd, off = Math.exp(-Y);
  const p = off * (o.call ? F * normal(d1) - o.strike * normal(d2) : o.strike * normal(-d2) - F * normal(-d1));
  return Math.max(0.05, Math.round(Math.max(p, 0) * 20) / 20);
}
const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
export const optionName = (o) => `${o.root === 'NIFTY' ? 'NIFTY' : 'BANK NIFTY'} ${o.strike} ${o.call ? 'Call' : 'Put'}, ${Number(o.day.slice(8))} ${MONTHS[Number(o.day.slice(5, 7)) - 1]}`;

// The index chart turned into the option's, with VIX as it was at each candle.
export function optionChart(symbol, index, vix) {
  const o = parseOption(symbol), v = vix.points;
  let i = 0;
  const vixAt = (t) => { while (i + 1 < v.length && v[i + 1][0] <= t) i++; return v[i]?.[4] ?? vix.quote.price; };
  const q = index.quote, prevClose = q.time - ((q.time + 5.5 * 3600e3) % DAY) + 15.5 * 3600e3 - DAY;
  return {
    quote: { symbol, name: optionName(o), price: optionPrice(o, q.price, vix.quote.price, q.time), prev: q.prev == null ? null : optionPrice(o, q.prev, vix.quote.prev ?? vix.quote.price, prevClose), time: q.time },
    points: index.points.map(([t, ...p]) => { const x = vixAt(t), [a, h, l, c] = p.slice(0, 4).map((n) => optionPrice(o, n, x, t)); return [t, a, Math.max(a, h, l, c), Math.min(a, h, l, c), c, 0]; }),
  };
}
export function chain(name, day, spot, vix, now) {
  const { step, lot } = ROOTS[name], mid = Math.round(spot / step) * step;
  return { lot, rows: Array.from({ length: 21 }, (_, i) => mid + (i - 10) * step).map((k) => {
    const side = (call) => { const symbol = optionSymbol(name, day, k, call); return { symbol, price: optionPrice(parseOption(symbol), spot, vix, now) }; };
    return { strike: k, call: side(true), put: side(false) };
  }) };
}
