// Market data inside Google Apps Script. Same functions as ../market.js, without promises.
/* global UrlFetchApp, CacheService */
import { isCommodity, sourceOf, RUPEES, chartInRupees, candlesInRupees, chartPath, candlesPath, companyPath, searchPath, sparkPath, readSpark, inTwenties, readChart, readCandles, readCompany, readSearch } from '../yahoo.js';
const BASE = 'https://query1.finance.yahoo.com';

// Fetches many paths together. Each answer is { body } or { error }.
function getAll(paths) {
  const out = [];
  for (let i = 0; i < paths.length; i += 20) {
    const batch = paths.slice(i, i + 20).map((p) => ({ url: BASE + p, muteHttpExceptions: true, headers: { 'User-Agent': 'Mozilla/5.0' } }));
    for (const r of UrlFetchApp.fetchAll(batch)) {
      const code = r.getResponseCode();
      try { out.push(code === 200 ? { body: JSON.parse(r.getContentText()) } : { error: `Market data returned HTTP ${code}` }); }
      catch { out.push({ error: 'Market data sent an unreadable answer' }); }
    }
  }
  return out;
}
function get(path) {
  const [r] = getAll([path]);
  if (r.error) throw new Error(r.error);
  return r.body;
}

const rawChart = (symbol, range) => readChart(get(chartPath(symbol, range)), symbol, range);
const rawCandles = (symbol) => readCandles(get(candlesPath(symbol)), symbol);
export const chart = (symbol, range = '1d') => (isCommodity(symbol)
  ? chartInRupees(rawChart(sourceOf(symbol), range), rawChart(RUPEES, range), symbol) : rawChart(symbol, range));
export const candles = (symbol) => (isCommodity(symbol)
  ? candlesInRupees(rawCandles(sourceOf(symbol)), rawCandles(RUPEES), symbol) : rawCandles(symbol));
export const search = (q) => readSearch(get(searchPath(q)));

export function quotes(symbols) {
  const all = [...new Set(symbols)], out = {}, errors = {}, fresh = {};
  if (!all.length) return { quotes: out, errors };
  const cache = CacheService.getScriptCache(), hits = cache.getAll(all.map((s) => `q|${s}`));
  for (const s of all) if (hits[`q|${s}`]) out[s] = JSON.parse(hits[`q|${s}`]);
  const need = all.filter((s) => !out[s]);
  const paths = need.map((s) => chartPath(sourceOf(s), '1d'));
  if (need.some(isCommodity)) paths.push(chartPath(RUPEES, '1d'));
  const got = getAll(paths), fx = got[need.length];
  need.forEach((s, i) => {
    const r = got[i];
    try {
      if (r.error) throw new Error(r.error);
      const c = readChart(r.body, sourceOf(s), '1d');
      if (isCommodity(s) && fx.error) throw new Error(fx.error);
      out[s] = (isCommodity(s) ? chartInRupees(c, readChart(fx.body, RUPEES, '1d'), s) : c).quote;
      fresh[`q|${s}`] = JSON.stringify(out[s]);
    } catch (e) { errors[s] = e.message; }
  });
  if (Object.keys(fresh).length) cache.putAll(fresh, 15);
  return { quotes: out, errors };
}
export function quote(symbol) {
  const r = quotes([symbol]);
  if (!r.quotes[symbol]) throw new Error(r.errors[symbol]);
  return r.quotes[symbol];
}

export function day(symbols) {
  const groups = inTwenties(symbols), out = {};
  getAll(groups.map(sparkPath)).forEach((r) => { if (!r.error) Object.assign(out, readSpark(r.body)); });
  return { day: out, missing: symbols.filter((s) => !out[s]).length };
}

export function histories(symbols) {
  const all = [...symbols], found = {}, errors = {}, firms = {}, fresh = {};
  const cache = CacheService.getScriptCache(), hits = cache.getAll(all.map((s) => `f|${s}`));
  const need = all.filter((s) => !hits[`f|${s}`] && !isCommodity(s));
  for (const s of all) if (hits[`f|${s}`]) firms[s] = JSON.parse(hits[`f|${s}`]);
  getAll(need.map(companyPath)).forEach((r, i) => {
    if (r.error) return;
    firms[need[i]] = readCompany(r.body);
    fresh[`f|${need[i]}`] = JSON.stringify(firms[need[i]]);
  });
  if (Object.keys(fresh).length) cache.putAll(fresh, 21600);
  const paths = all.map((s) => candlesPath(sourceOf(s)));
  if (all.some(isCommodity)) paths.push(candlesPath(RUPEES));
  const got = getAll(paths), fx = got[all.length];
  all.forEach((s, i) => {
    const r = got[i];
    try {
      if (r.error) throw new Error(r.error);
      if (isCommodity(s) && fx.error) throw new Error(fx.error);
      const c = readCandles(r.body, sourceOf(s));
      found[s] = { candles: isCommodity(s) ? candlesInRupees(c, readCandles(fx.body, RUPEES), s) : c, company: firms[s] ?? null };
    } catch (e) { errors[s] = e.message; }
  });
  return { found, errors };
}
