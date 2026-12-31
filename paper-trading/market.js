// Market data for the Node server. gas/market.js offers the same functions inside Google Apps Script.
// To use a broker feed instead, replace both with ones that return the same shapes.
import { isStock, isCommodity, sourceOf, sourcesOf, derive, chartPath, candlesPath, companyPath, searchPath, sparkPath, readSpark, inTwenties, readChart, readCandles, readCompany, readSearch, bringUp, dayKey } from './yahoo.js';
const NSE = 'https://nsearchives.nseindia.com';
const BASE = process.env.YAHOO_BASE || 'https://query1.finance.yahoo.com';

async function get(path) {
  const res = await fetch(BASE + path, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(10e3) });
  if (!res.ok) throw new Error(`Market data returned HTTP ${res.status}`);
  return res.json();
}

// One of NSE's daily files as text, or null when there is none for that day. The phone unpacks zips itself.
export async function nseFile(path) {
  const res = await fetch(NSE + path, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(30e3) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`NSE returned HTTP ${res.status}`);
  return res.unpacked || !path.endsWith('.zip') ? res.text() : unzip(await res.arrayBuffer());
}
// Reads the one file in a zip.
async function unzip(buffer) {
  const v = new DataView(buffer);
  let end = v.byteLength - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('NSE sent an unreadable file');
  const dir = v.getUint32(end + 16, true), size = v.getUint32(dir + 20, true), at = v.getUint32(dir + 42, true);
  const from = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true);
  return new Response(new Blob([buffer.slice(from, from + size)]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
}

const cache = new Map();
function remember(key, ms, load) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ms) return hit.data;
  const data = load();
  cache.set(key, { at: Date.now(), data });
  data.catch(() => cache.delete(key));
  return data;
}

const rawChart = (symbol, range = '1d') =>
  remember(`${symbol}|${range}`, 10e3, async () => readChart(await get(chartPath(symbol, range)), symbol, range));
export async function chart(symbol, range = '1d') {
  return derive(symbol, await Promise.all(sourcesOf(symbol).map((s) => rawChart(s, range))));
}
const rawCandles = (symbol) => remember(`${symbol}|candles`, 30 * 60e3, async () => readCandles(await get(candlesPath(symbol)), symbol));
export const candles = (symbol) => rawCandles(sourceOf(symbol));
const company = (symbol) => remember(`${symbol}|company`, 12 * 3600e3, async () => readCompany(await get(companyPath(symbol))))
  .catch((e) => { console.error(`No company results for ${symbol}: ${e.cause?.message || e.message}`); return null; });
export const quote = async (symbol) => (await chart(symbol, '1d')).quote;
export const search = async (q) => readSearch(await get(searchPath(q)));

export async function quotes(symbols) {
  const out = {}, errors = {};
  await Promise.all([...new Set(symbols)].map(async (s) => {
    try { out[s] = await quote(s); } catch (e) { errors[s] = e.cause?.message || e.message; }
  }));
  return { quotes: out, errors };
}

// Today's prices for hundreds of stocks. Groups that fail are left out and counted.
export async function day(symbols) {
  const todo = inTwenties(symbols), out = {};
  let missing = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let g; (g = todo.shift());) {
      try { const got = readSpark(await get(sparkPath(g))); Object.assign(out, got); missing += g.filter((s) => !got[s]).length; }
      catch { missing += g.length; }
    }
  }));
  return { day: out, missing };
}

// Price history and company results for many stocks, a few at a time to stay polite to the source.
async function each(symbols, n, load) {
  const todo = [...symbols], found = {}, errors = {};
  await Promise.all(Array.from({ length: n }, async () => {
    for (let s; (s = todo.shift());) {
      try { const [c, f] = await Promise.all([load(s), isStock(s) ? company(s) : null]); found[s] = { candles: c, company: f }; }
      catch (e) { errors[s] = e.cause?.message || e.message; }
    }
  }));
  return { found, errors };
}
export const histories = (symbols) => each(symbols, 4, candles);

// The same with today's candle as it stands now. Two years are fetched once a day and kept as plain numbers, which
// is small enough for a thousand stocks; after that only today's prices are asked for.
const kept = new Map();
export async function live(symbols) {
  const now = Date.now(), key = dayKey(now), old = key.endsWith('closed') ? [] : symbols.filter((s) => kept.get(s)?.key === key && now - kept.get(s).at > 45e3);
  const { day: fresh } = old.length ? await day(old) : { day: {} };
  return each(symbols, 6, async (s) => {
    if (isCommodity(s)) return remember(`${s}|live`, 60e3, async () => readCandles(await get(candlesPath(sourceOf(s), '2y')), sourceOf(s), true));
    const k = kept.get(s);
    let c;
    if (k?.key === key) {
      c = [];
      for (let i = 0; i < k.n.length; i += 5) c.push({ t: k.n[i], o: k.n[i + 1], h: k.n[i + 2], l: k.n[i + 3], c: k.n[i + 4] });
      if (!fresh[s]) return c;
      c = bringUp(c, fresh[s]);
    } else c = readCandles(await get(candlesPath(s, '2y')), s, true);
    kept.set(s, { key, at: now, n: Float64Array.from(c.flatMap((d) => [d.t, d.o, d.h, d.l, d.c])) });
    return c;
  });
}
