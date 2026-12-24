// Chart indicators with their usual settings. Points are [time, open, high, low, close, volume], oldest first.
// Every result is a list as long as the points, with null until there is enough history.
const day = (t) => Math.floor((t + 5.5 * 3600e3) / 86400e3);

export const sma = (v, n) => {
  let sum = 0;
  return v.map((x, i) => { sum += x - (i >= n ? v[i - n] : 0); return i < n - 1 ? null : sum / n; });
};
// Smoothing that starts from a plain average of the first n values. k = 2/(n+1) is an EMA, 1/n is Wilder's.
function smooth(v, n, k) {
  const start = v.findIndex((x) => x != null);
  let last = null, sum = 0;
  return v.map((x, i) => {
    if (start < 0 || i < start) return null;
    if (i < start + n - 1) { sum += x; return null; }
    last = last == null ? (sum + x) / n : last + k * (x - last);
    return last;
  });
}
export const ema = (v, n) => smooth(v, n, 2 / (n + 1));
const wilder = (v, n) => smooth(v, n, 1 / n);
const join = (a, b, f) => a.map((x, i) => (x == null || b[i] == null ? null : f(x, b[i])));

export function rsi(c, n = 14) {
  const step = c.map((x, i) => (i ? x - c[i - 1] : null));
  const up = wilder(step.map((x) => (x == null ? null : Math.max(x, 0))), n), down = wilder(step.map((x) => (x == null ? null : Math.max(-x, 0))), n);
  return join(up, down, (u, d) => (u + d === 0 ? 50 : (100 * u) / (u + d)));
}
export function bollinger(c, n = 20, k = 2) {
  const mid = sma(c, n);
  const dev = mid.map((m, i) => (m == null ? null : Math.sqrt(c.slice(i - n + 1, i + 1).reduce((a, x) => a + (x - m) ** 2, 0) / n)));
  return [join(mid, dev, (m, d) => m + k * d), join(mid, dev, (m, d) => m - k * d)];
}
export function macd(c) {
  const line = join(ema(c, 12), ema(c, 26), (a, b) => a - b), signal = ema(line, 9);
  return [line, signal, join(line, signal, (a, b) => a - b)];
}
export function stochastic(p, n = 14) {
  const raw = p.map((x, i) => {
    if (i < n - 1) return null;
    const w = p.slice(i - n + 1, i + 1), hi = Math.max(...w.map((d) => d[2])), lo = Math.min(...w.map((d) => d[3]));
    return hi === lo ? 50 : (100 * (x[4] - lo)) / (hi - lo);
  });
  const avg3 = (v) => v.map((x, i) => (i < 2 || v[i - 2] == null ? null : (v[i - 2] + v[i - 1] + x) / 3));
  const k = avg3(raw);
  return [k, avg3(k)];
}
const range = (p) => p.map((x, i) => (i ? Math.max(x[2], p[i - 1][4]) - Math.min(x[3], p[i - 1][4]) : null));
export function adx(p, n = 14) {
  const tr = wilder(range(p), n);
  const move = (f) => join(wilder(p.map((x, i) => (i ? f(x[2] - p[i - 1][2], p[i - 1][3] - x[3]) : null)), n), tr, (m, r) => (r ? (100 * m) / r : 0));
  const plus = move((u, d) => (u > d && u > 0 ? u : 0)), minus = move((u, d) => (d > u && d > 0 ? d : 0));
  return [wilder(join(plus, minus, (a, b) => (a + b ? (100 * Math.abs(a - b)) / (a + b) : 0)), n), plus, minus];
}
// The line, and 1 while the trend is up or -1 while it is down.
export function supertrend(p, n = 10, k = 3) {
  const atr = wilder(range(p), n), line = [], dir = [];
  let up = null, down = null, d = 1;
  p.forEach((x, i) => {
    if (atr[i] == null) { line.push(null); dir.push(null); return; }
    const mid = (x[2] + x[3]) / 2, before = p[i - 1][4], hi = mid + k * atr[i], lo = mid - k * atr[i];
    const oldUp = up, oldDown = down;
    up = oldUp == null || hi < oldUp || before > oldUp ? hi : oldUp;
    down = oldDown == null || lo > oldDown || before < oldDown ? lo : oldDown;
    if (oldUp != null) d = d < 0 && x[4] > oldUp ? 1 : d > 0 && x[4] < oldDown ? -1 : d;
    line.push(d > 0 ? down : up); dir.push(d);
  });
  return [line, dir];
}
// Volume-weighted average price, starting again each day.
export function vwap(p) {
  let today = null, money = 0, volume = 0;
  return p.map(([t, , h, l, c, v]) => {
    if (day(t) !== today) { today = day(t); money = volume = 0; }
    money += ((h + l + c) / 3) * v; volume += v;
    return volume ? money / volume : null;
  });
}

// Everything for one chart. "lead" is older candles of the same length, used only so the lines start in time.
export function indicators(points, lead, intraday) {
  const all = [...lead.filter((x) => x[0] < points[0]?.[0]), ...points], c = all.map((x) => x[4]);
  const cut = (v) => v.slice(all.length - points.length).map((x) => (x == null ? null : Number(x.toPrecision(7))));
  const some = (v) => (v.some((x) => x != null && x !== 0) ? [cut(v)] : null);
  return {
    sma20: [cut(sma(c, 20))], sma50: [cut(sma(c, 50))], sma200: [cut(sma(c, 200))], ema9: [cut(ema(c, 9))], ema21: [cut(ema(c, 21))],
    bb: bollinger(c).map(cut), vwap: intraday ? some(vwap(all)) : null, st: supertrend(all).map(cut),
    vol: some(all.map((x) => x[5])), rsi: [cut(rsi(c))], macd: macd(c).map(cut), stoch: stochastic(all).map(cut), adx: adx(all).map(cut),
  };
}
