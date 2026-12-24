// Requests to, and answers from, Yahoo Finance's public endpoints (unofficial, no key needed).
import { VIX, isOption, parseOption, optionChart } from './options.js';
// Chart ranges with the candle sizes each may use, the usual one first. A range is written "1d" or, with a size, "1d@15m".
export const SIZES = {
  '1d': ['5m', '1m', '10m', '15m', '1h'], '5d': ['15m', '5m', '10m', '1h'], '1mo': ['1d', '15m', '1h'],
  '6mo': ['1d', '1h', '1wk'], '1y': ['1d', '1wk'], '5y': ['1wk', '1d'],
};
// Longer history with the same candles, so that averages are ready at the chart's left edge.
const LEAD = {
  '1m': () => '5d', '5m': (r) => (r === '1d' ? '5d' : '1mo'), '10m': () => '1mo', '15m': (r) => (r === '1mo' ? '60d' : '1mo'),
  '1h': (r) => (r === '6mo' ? '1y' : '6mo'), '1d': (r) => (r === '5y' ? '10y' : '2y'), '1wk': () => '10y',
};
export function readRange(range) {
  const [base, size] = range.replace('+', '').split('@');
  if (!Object.prototype.hasOwnProperty.call(SIZES, base) || (size && !SIZES[base].includes(size))) throw new Error('Unknown range');
  return { base, size: size ?? SIZES[base][0], lead: range.endsWith('+') };
}
// The source has no ten-minute candles, so they are made from pairs of five-minute ones, counted from the 9:15 opening.
export function inTens(points, symbol) {
  const from = symbol.includes('=') ? 0 : 5, out = [];
  let last = null;
  for (const [t, o, h, l, c, v] of points) {
    const k = Math.floor((t / 60e3 + from) / 10), p = out.at(-1);
    if (p && k === last) { p[2] = Math.max(p[2], h); p[3] = Math.min(p[3], l); p[4] = c; p[5] += v; } else out.push([t, o, h, l, c, v]);
    last = k;
  }
  return out;
}

export const isStock = (s) => typeof s === 'string' && /^[A-Z0-9&-]{1,20}\.(NS|BO)$/.test(s);
export const INDICES = ['^NSEI', '^BSESN', '^NSEBANK', '^CNXIT'];
export const isIndex = (s) => INDICES.includes(s);

// MCX has no free feed, so commodities show the world futures price as it is quoted, in dollars. Practice money is in
// rupees, so buying and selling turns dollars into rupees for the unit traded here: "times" of the quoted unit.
export const COMMODITIES = {
  'GOLD.MC': { source: 'GC=F', times: 1 / 31.1034768, name: 'Gold, 1 g' }, // quoted per troy ounce
  'SILVER.MC': { source: 'SI=F', times: 100 / 31.1034768, name: 'Silver, 100 g' },
  'CRUDEOIL.MC': { source: 'CL=F', times: 1, name: 'Crude oil, 1 barrel' },
  'NATGAS.MC': { source: 'NG=F', times: 1, name: 'Natural gas, 1 mmBtu' },
  'COPPER.MC': { source: 'HG=F', times: 1 / 0.45359237, name: 'Copper, 1 kg' }, // quoted per pound
};
export const isCommodity = (s) => Object.prototype.hasOwnProperty.call(COMMODITIES, s);
export const RUPEES = 'INR=X';
export const sourceOf = (s) => (isCommodity(s) ? COMMODITIES[s].source : s);
// The Yahoo charts a symbol is made from, and the making of it.
export const sourcesOf = (s) => (isCommodity(s) ? [sourceOf(s), RUPEES] : isOption(s) ? [parseOption(s).index, VIX] : [s]);
export const derive = (s, [a, b]) => (isCommodity(s) ? withRate(a, b, s) : isOption(s) ? optionChart(s, a, b) : a);

// The price stays in dollars; "k" is how many rupees one dollar of it costs for one unit traded.
export const withRate = (c, fx, symbol) => ({ ...c, quote: { ...c.quote, symbol, name: COMMODITIES[symbol].name, k: fx.quote.price * COMMODITIES[symbol].times } });

// A range ending in "+" asks for its longer history.
export function chartPath(symbol, range) {
  const { base, size, lead } = readRange(range);
  return `/v8/finance/chart/${encodeURIComponent(symbol)}?range=${lead ? LEAD[size](base) : base}&interval=${size === '10m' ? '5m' : size}`;
}
export const candlesPath = (symbol, range = '5y') => `/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=1d`;
// Today's five-minute prices of up to 20 stocks in one answer.
export const sparkPath = (symbols) => `/v8/finance/spark?symbols=${symbols.map(encodeURIComponent).join(',')}&range=1d&interval=5m`;
export function readSpark(body) {
  const out = {};
  for (const [s, d] of Object.entries(body ?? {})) {
    const p = (d?.timestamp ?? []).map((t, i) => [t * 1000, d.close?.[i]]).filter((x) => Number.isFinite(x[1]));
    if (p.length) out[s] = { prev: d.previousClose ?? d.chartPreviousClose ?? null, closes: p.map((x) => x[1]), time: p.at(-1)[0] };
  }
  return out;
}
export const inTwenties = (list) => Array.from({ length: Math.ceil(list.length / 20) }, (_, i) => list.slice(i * 20, i * 20 + 20));
export const searchPath = (q) => `/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=15&newsCount=0`;
export function companyPath(symbol) {
  const now = Math.floor(Date.now() / 1000);
  return `/ws/fundamentals-timeseries/v1/finance/timeseries/${encodeURIComponent(symbol)}`
    + `?type=annualOperatingRevenue,annualNetIncome,annualOperatingIncome,annualStockholdersEquity,annualTotalDebt,annualOperatingCashFlow,quarterlyNetIncome,quarterlyPeRatio&period1=${now - 5 * 366 * 86400}&period2=${now}`;
}

export function readChart(body, symbol, range) {
  const r = body?.chart?.result?.[0];
  const m = r?.meta;
  if (!Number.isFinite(m?.regularMarketPrice) || !Number.isFinite(m?.regularMarketTime)) throw new Error(`No price for ${symbol}`);
  const k = r.indicators?.quote?.[0] ?? {}, { base, size } = readRange(range ?? '1d');
  let prev = m.previousClose ?? (base === '1d' ? m.chartPreviousClose : null) ?? null;
  // For indices the source can name an older day's close as the previous one, while its own percentage is right.
  const pct = m.regularMarketChangePercent, real = Number.isFinite(pct) && pct > -100 ? m.regularMarketPrice / (1 + pct / 100) : null;
  if (symbol[0] === '^' && prev != null && real && Math.abs(prev / real - 1) > 5e-4) prev = Math.round(real * 100) / 100;
  const points = (r.timestamp ?? []).map((t, i) => [t * 1000, k.open?.[i], k.high?.[i], k.low?.[i], k.close?.[i], k.volume?.[i] ?? 0]).filter((p) => p.every(Number.isFinite));
  return {
    quote: { symbol, name: m.longName || m.shortName || symbol, price: m.regularMarketPrice, prev, time: m.regularMarketTime * 1000 },
    points: size === '10m' ? inTens(points, symbol) : points,
  };
}

// Finished daily candles. Today's is left out until trading has ended, unless "live" asks for it as it stands now.
export function readCandles(body, symbol, live = false) {
  const r = body?.chart?.result?.[0], q = r?.indicators?.quote?.[0];
  if (!q) throw new Error(`No history for ${symbol}`);
  const now = new Date(Date.now() + 5.5 * 3600e3);
  const today = Math.floor(now / 86400e3), ended = isStock(symbol) && now.getUTCHours() * 60 + now.getUTCMinutes() >= 945;
  const data = (r.timestamp ?? []).map((t, i) => ({ t: t * 1000, o: q.open[i], h: q.high[i], l: q.low[i], c: q.close[i] }))
    .filter((d) => [d.o, d.h, d.l, d.c].every((n) => Number.isFinite(n) && n > 0))
    .filter((d) => live || ended || Math.floor((d.t + 5.5 * 3600e3) / 86400e3) < today);
  // The source can list the running day twice: once from the open and once at the latest price.
  return live ? data.reduce((all, d) => (all.length && istDay(all.at(-1).t) === istDay(d.t) ? [...all.slice(0, -1), joinDay(all.at(-1), d)] : (all.push(d), all)), []) : data;
}
const istDay = (t) => Math.floor((t + 5.5 * 3600e3) / 86400e3);
const joinDay = (a, b) => ({ t: b.t, o: a.o, h: Math.max(a.h, b.h), l: Math.min(a.l, b.l), c: b.c });

// Brings the candles up to date with a stock's five-minute prices, adding today's if it is not there yet.
export function bringUp(candles, spark) {
  const last = candles.at(-1);
  if (!last || !spark || spark.time <= last.t) return candles;
  const now = { t: spark.time, o: spark.closes[0], h: Math.max(...spark.closes), l: Math.min(...spark.closes), c: spark.closes.at(-1) };
  return istDay(last.t) === istDay(now.t) ? [...candles.slice(0, -1), joinDay(last, now)] : [...candles, now];
}
// Changes at midnight and again when the day's closing prices are in, after which older copies are fetched anew.
export const dayKey = (now) => { const t = now + 5.5 * 3600e3; return `${istDay(now)}${t % 86400e3 >= 945 * 60e3 ? 'closed' : ''}`; };
// Is this day's candle still moving?
export const moving = (candles, now) => candles.length > 0 && istDay(candles.at(-1).t) === istDay(now) && !dayKey(now).endsWith('closed');

// Yearly sales and profit, and P/E. Null when there are no results.
export function readCompany(body) {
  const rows = (type) => (body?.timeseries?.result?.find((r) => r.meta?.type?.[0] === type)?.[type] ?? [])
    .filter(Boolean).sort((a, b) => a.asOfDate.localeCompare(b.asOfDate));
  const series = (type) => rows(type).map((x) => x.reportedValue?.raw).filter(Number.isFinite);
  const profit = series('annualNetIncome'), sales = series('annualOperatingRevenue');
  // The latest quarter against the same one a year earlier, when both are there.
  const quarters = rows('quarterlyNetIncome'), q = quarters.at(-1), old = q && quarters.find((x) => x.asOfDate.slice(5) === q.asOfDate.slice(5) && Number(x.asOfDate.slice(0, 4)) === Number(q.asOfDate.slice(0, 4)) - 1);
  // Balance-sheet figures count only when they are from the same year-end as the profit.
  const same = (type) => rows(type).find((x) => x.asOfDate === rows('annualNetIncome').at(-1).asOfDate)?.reportedValue?.raw ?? null;
  return profit.length ? {
    equity: same('annualStockholdersEquity'), debt: same('annualTotalDebt'), cash: same('annualOperatingCashFlow'),
    lender: !rows('annualOperatingIncome').length, // banks and lenders report none, and borrowing is their business
    quarter: old ? q.reportedValue?.raw ?? null : null, quarterBefore: old?.reportedValue?.raw ?? null,
    profit: profit.at(-1), profitBefore: profit.at(-2) ?? null,
    sales: sales.at(-1) ?? null, salesBefore: sales.at(-2) ?? null, pe: series('quarterlyPeRatio').at(-1) ?? null,
    currency: rows('annualNetIncome').at(-1).currencyCode, // some companies, such as Infosys, report in USD
  } : null;
}

export const readSearch = (body) => (body.quotes ?? []).filter((x) => isStock(x.symbol))
  .map((x) => ({ symbol: x.symbol, name: x.longname || x.shortname || x.symbol }));
