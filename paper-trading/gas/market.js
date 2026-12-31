// Market data inside Google Apps Script. Same functions as ../market.js, without promises.
/* global UrlFetchApp, CacheService, Utilities */
import { isStock, isCommodity, sourceOf, sourcesOf, derive, chartPath, candlesPath, companyPath, searchPath, sparkPath, readSpark, inTwenties, readChart, readCandles, readCompany, readSearch } from '../yahoo.js';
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

export function nseFile(path) {
  const r = UrlFetchApp.fetch('https://nsearchives.nseindia.com' + path, { muteHttpExceptions: true, headers: { 'User-Agent': 'Mozilla/5.0' } });
  if (r.getResponseCode() === 404) return null;
  if (r.getResponseCode() !== 200) throw new Error(`NSE returned HTTP ${r.getResponseCode()}`);
  if (!path.endsWith('.zip')) return r.getContentText();
  return Utilities.unzip(r.getBlob().setContentType('application/zip'))[0].getDataAsString();
}

const rawChart = (symbol, range) => readChart(get(chartPath(symbol, range)), symbol, range);
const rawCandles = (symbol) => readCandles(get(candlesPath(symbol)), symbol);
export const chart = (symbol, range = '1d') => derive(symbol, sourcesOf(symbol).map((s) => rawChart(s, range)));
export const candles = (symbol) => rawCandles(sourceOf(symbol));
export const search = (q) => readSearch(get(searchPath(q)));

export function quotes(symbols) {
  const all = [...new Set(symbols)], out = {}, errors = {}, fresh = {};
  if (!all.length) return { quotes: out, errors };
  const cache = CacheService.getScriptCache(), hits = cache.getAll(all.map((s) => `q|${s}`));
  for (const s of all) if (hits[`q|${s}`]) out[s] = JSON.parse(hits[`q|${s}`]);
  const need = all.filter((s) => !out[s]);
  const raw = [...new Set(need.flatMap(sourcesOf))], got = {};
  getAll(raw.map((s) => chartPath(s, '1d'))).forEach((r, i) => { got[raw[i]] = r; });
  need.forEach((s) => {
    try {
      out[s] = derive(s, sourcesOf(s).map((x) => {
        if (got[x].error) throw new Error(got[x].error);
        return readChart(got[x].body, x, '1d');
      })).quote;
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

// With today's candle as it stands now.
export const live = (symbols) => histories(symbols, true);
export function histories(symbols, recent = false) {
  const all = [...symbols], found = {}, errors = {}, firms = {}, fresh = {};
  const cache = CacheService.getScriptCache(), hits = cache.getAll(all.map((s) => `g|${s}`));
  const need = all.filter((s) => !hits[`g|${s}`] && isStock(s));
  for (const s of all) if (hits[`g|${s}`]) firms[s] = JSON.parse(hits[`g|${s}`]);
  getAll(need.map(companyPath)).forEach((r, i) => {
    if (r.error) return;
    firms[need[i]] = readCompany(r.body);
    fresh[`g|${need[i]}`] = JSON.stringify(firms[need[i]]);
  });
  if (Object.keys(fresh).length) cache.putAll(fresh, 21600);
  const paths = all.map((s) => candlesPath(sourceOf(s), recent ? '2y' : '5y'));
  const got = getAll(paths);
  all.forEach((s, i) => {
    const r = got[i];
    try {
      if (r.error) throw new Error(r.error);
      const c = readCandles(r.body, sourceOf(s), recent);
      found[s] = { candles: c, company: firms[s] ?? null };
    } catch (e) { errors[s] = e.message; }
  });
  return { found, errors };
}
