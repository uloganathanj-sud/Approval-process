// Real NSE/BSE prices from Yahoo Finance's public chart endpoint (unofficial, no key needed).
// To use a broker feed instead, provide an object with the same quote/chart/search methods.
const BASE = process.env.YAHOO_BASE || 'https://query1.finance.yahoo.com';
const RANGES = { '1d': '5m', '5d': '15m', '1mo': '1d', '6mo': '1d', '1y': '1d', '5y': '1wk' };
const TTL = 10e3;

export const isStock = (s) => typeof s === 'string' && /^[A-Z0-9&-]{1,20}\.(NS|BO)$/.test(s);
export const isIndex = (s) => s === '^NSEI' || s === '^BSESN';

async function get(path) {
  const res = await fetch(BASE + path, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(10e3) });
  if (!res.ok) throw new Error(`Market data returned HTTP ${res.status}`);
  return res.json();
}

const cache = new Map();
export function chart(symbol, range = '1d') {
  if (!RANGES[range]) throw new Error('Unknown range');
  const key = `${symbol}|${range}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.data;
  const data = load(symbol, range);
  cache.set(key, { at: Date.now(), data });
  data.catch(() => cache.delete(key));
  return data;
}

async function load(symbol, range) {
  const body = await get(`/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=${RANGES[range]}`);
  const r = body?.chart?.result?.[0];
  const m = r?.meta;
  if (!Number.isFinite(m?.regularMarketPrice) || !Number.isFinite(m?.regularMarketTime)) throw new Error(`No price for ${symbol}`);
  const k = r.indicators?.quote?.[0] ?? {};
  const prev = m.previousClose ?? (range === '1d' ? m.chartPreviousClose : null) ?? null;
  return {
    quote: { symbol, name: m.longName || m.shortName || symbol, price: m.regularMarketPrice, prev, time: m.regularMarketTime * 1000 },
    points: (r.timestamp ?? []).map((t, i) => [t * 1000, k.open?.[i], k.high?.[i], k.low?.[i], k.close?.[i]]).filter((p) => p.every(Number.isFinite)),
  };
}

// Five years of finished daily candles. Today's candle is left out until trading has ended.
const daily = new Map();
export async function candles(symbol) {
  const hit = daily.get(symbol);
  if (hit && Date.now() - hit.at < 30 * 60e3) return hit.data;
  const body = await get(`/v8/finance/chart/${encodeURIComponent(symbol)}?range=5y&interval=1d`);
  const r = body?.chart?.result?.[0], q = r?.indicators?.quote?.[0];
  if (!q) throw new Error(`No history for ${symbol}`);
  const now = new Date(Date.now() + 5.5 * 3600e3);
  const today = Math.floor(now / 86400e3), ended = now.getUTCHours() * 60 + now.getUTCMinutes() >= 945;
  const data = (r.timestamp ?? []).map((t, i) => ({ t: t * 1000, o: q.open[i], h: q.high[i], l: q.low[i], c: q.close[i] }))
    .filter((d) => [d.o, d.h, d.l, d.c].every((n) => Number.isFinite(n) && n > 0))
    .filter((d) => ended || Math.floor((d.t + 5.5 * 3600e3) / 86400e3) < today);
  daily.set(symbol, { at: Date.now(), data });
  return data;
}

// Yearly sales and profit, and P/E. Returns null when unavailable, so analysis can go on without it.
const firms = new Map();
export async function company(symbol) {
  const hit = firms.get(symbol);
  if (hit && Date.now() - hit.at < 12 * 3600e3) return hit.data;
  const now = Math.floor(Date.now() / 1000);
  let data = null;
  try {
    const body = await get(`/ws/fundamentals-timeseries/v1/finance/timeseries/${encodeURIComponent(symbol)}`
      + `?type=annualOperatingRevenue,annualNetIncome,quarterlyPeRatio&period1=${now - 5 * 366 * 86400}&period2=${now}`);
    const rows = (type) => (body?.timeseries?.result?.find((r) => r.meta?.type?.[0] === type)?.[type] ?? [])
      .filter(Boolean).sort((a, b) => a.asOfDate.localeCompare(b.asOfDate));
    const series = (type) => rows(type).map((x) => x.reportedValue?.raw).filter(Number.isFinite);
    const profit = series('annualNetIncome'), sales = series('annualOperatingRevenue');
    if (profit.length) data = {
      profit: profit.at(-1), profitBefore: profit.at(-2) ?? null,
      sales: sales.at(-1) ?? null, salesBefore: sales.at(-2) ?? null, pe: series('quarterlyPeRatio').at(-1) ?? null,
      currency: rows('annualNetIncome').at(-1).currencyCode, // some companies, such as Infosys, report in USD
    };
  } catch (e) { console.error(`No company results for ${symbol}: ${e.cause?.message || e.message}`); return null; }
  firms.set(symbol, { at: Date.now(), data });
  return data;
}

export const quote = async (symbol) => (await chart(symbol, '1d')).quote;

export async function quotes(symbols) {
  const out = {}, errors = {};
  await Promise.all([...new Set(symbols)].map(async (s) => {
    try { out[s] = await quote(s); } catch (e) { errors[s] = e.cause?.message || e.message; }
  }));
  return { quotes: out, errors };
}

export async function search(q) {
  const body = await get(`/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=15&newsCount=0`);
  return (body.quotes ?? []).filter((x) => isStock(x.symbol))
    .map((x) => ({ symbol: x.symbol, name: x.longname || x.shortname || x.symbol }));
}
