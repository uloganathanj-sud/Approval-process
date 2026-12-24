// Requests to, and answers from, Yahoo Finance's public endpoints (unofficial, no key needed).
const RANGES = { '1d': '5m', '5d': '15m', '1mo': '1d', '6mo': '1d', '1y': '1d', '5y': '1wk' };

export const isStock = (s) => typeof s === 'string' && /^[A-Z0-9&-]{1,20}\.(NS|BO)$/.test(s);
export const isIndex = (s) => s === '^NSEI' || s === '^BSESN';

export function chartPath(symbol, range) {
  if (!RANGES[range]) throw new Error('Unknown range');
  return `/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=${RANGES[range]}`;
}
export const candlesPath = (symbol) => `/v8/finance/chart/${encodeURIComponent(symbol)}?range=5y&interval=1d`;
export const searchPath = (q) => `/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=15&newsCount=0`;
export function companyPath(symbol) {
  const now = Math.floor(Date.now() / 1000);
  return `/ws/fundamentals-timeseries/v1/finance/timeseries/${encodeURIComponent(symbol)}`
    + `?type=annualOperatingRevenue,annualNetIncome,quarterlyPeRatio&period1=${now - 5 * 366 * 86400}&period2=${now}`;
}

export function readChart(body, symbol, range) {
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
export function readCandles(body, symbol) {
  const r = body?.chart?.result?.[0], q = r?.indicators?.quote?.[0];
  if (!q) throw new Error(`No history for ${symbol}`);
  const now = new Date(Date.now() + 5.5 * 3600e3);
  const today = Math.floor(now / 86400e3), ended = now.getUTCHours() * 60 + now.getUTCMinutes() >= 945;
  const data = (r.timestamp ?? []).map((t, i) => ({ t: t * 1000, o: q.open[i], h: q.high[i], l: q.low[i], c: q.close[i] }))
    .filter((d) => [d.o, d.h, d.l, d.c].every((n) => Number.isFinite(n) && n > 0))
    .filter((d) => ended || Math.floor((d.t + 5.5 * 3600e3) / 86400e3) < today);
  return data;
}

// Yearly sales and profit, and P/E. Null when there are no results.
export function readCompany(body) {
  const rows = (type) => (body?.timeseries?.result?.find((r) => r.meta?.type?.[0] === type)?.[type] ?? [])
    .filter(Boolean).sort((a, b) => a.asOfDate.localeCompare(b.asOfDate));
  const series = (type) => rows(type).map((x) => x.reportedValue?.raw).filter(Number.isFinite);
  const profit = series('annualNetIncome'), sales = series('annualOperatingRevenue');
  return profit.length ? {
    profit: profit.at(-1), profitBefore: profit.at(-2) ?? null,
    sales: sales.at(-1) ?? null, salesBefore: sales.at(-2) ?? null, pe: series('quarterlyPeRatio').at(-1) ?? null,
    currency: rows('annualNetIncome').at(-1).currencyCode, // some companies, such as Infosys, report in USD
  } : null;
}

export const readSearch = (body) => (body.quotes ?? []).filter((x) => isStock(x.symbol))
  .map((x) => ({ symbol: x.symbol, name: x.longname || x.shortname || x.symbol }));
