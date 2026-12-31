// Figures option traders look at for Nifty and Bank Nifty, above all the put-call ratio (PCR): open Put contracts
// divided by open Call contracts. They come from the files NSE publishes after each trading day. There is no free live
// feed, so this is once a day, in the evening.
import { event } from './protect.js';
import { PCR_HISTORY } from './pcr-history.js';
export const PCR_NAMES = { NIFTY: 'Nifty', BANKNIFTY: 'Bank Nifty' };
const HOUR = 3600e3, KEEP = 65;
const ist = (t) => new Date(t + 5.5 * HOUR).toISOString().slice(0, 10);
const weekend = (day) => [0, 6].includes(new Date(day).getUTCDay());
const before = (day, n = 1) => new Date(Date.parse(day) - n * 86400e3).toISOString().slice(0, 10);

// The file's address below NSE's archive.
export const pcrPath = (day) => `/content/fo/BhavCopy_NSE_FO_0_0_0_${day.replace(/-/g, '')}_F_0000.csv.zip`;

// The last trading day whose file should be out; NSE puts it up from about 7:20 pm. Holidays are not known here.
export function newestDay(now) {
  let day = ist(now - (19 * 60 + 20) * 60e3);
  while (weekend(day)) day = before(day);
  return day;
}

// Both days are counted over the same contracts, without the ones that ended that day. Otherwise the weekly expiry
// alone would make the ratio jump. The strikes and max pain are those of the next expiry.
export function readPcr(text, day) {
  const [head, ...lines] = text.trim().split(/\r?\n/), at = head.split(','), col = (n) => at.indexOf(n);
  const [date, kind, name, ends, type, strike, open, change, spot] = ['TradDt', 'FinInstrmTp', 'TckrSymb', 'XpryDt', 'OptnTp', 'StrkPric', 'OpnIntrst', 'ChngInOpnIntrst', 'UndrlygPric'].map(col);
  const all = {};
  for (const l of lines) {
    const c = l.split(',');
    if (c[kind] !== 'IDO' || !Object.prototype.hasOwnProperty.call(PCR_NAMES, c[name]) || c[date] !== day || c[ends] === day) continue;
    (all[c[name]] ??= []).push({ ends: c[ends], call: c[type] === 'CE', strike: Number(c[strike]), open: Number(c[open]), change: Number(c[change]), spot: Number(c[spot]) });
  }
  const out = { day }, round = (x) => Math.round(x * 1000) / 1000;
  for (const k of Object.keys(PCR_NAMES)) {
    const list = all[k] ?? [], sum = (call, f) => list.reduce((n, x) => (x.call === call ? n + f(x) : n), 0);
    const now = [true, false].map((c) => sum(c, (x) => x.open)), added = [true, false].map((c) => sum(c, (x) => x.change));
    const next = list.reduce((e, x) => (x.ends < e ? x.ends : e), '9999'), near = list.filter((x) => x.ends === next).sort((a, b) => a.strike - b.strike);
    const most = (call) => near.reduce((m, x) => (x.call === call && x.open > (m?.open ?? -1) ? x : m), null)?.strike;
    // What the holders of all these options would be paid if the index ended at this strike.
    const paid = (end) => near.reduce((n, x) => n + x.open * Math.max(0, x.call ? end - x.strike : x.strike - end), 0);
    let pain = null, least = Infinity;
    for (const s of new Set(near.map((x) => x.strike))) { const p = paid(s); if (p < least) { least = p; pain = s; } }
    const row = [round(now[1] / now[0]), round((now[1] - added[1]) / (now[0] - added[0])), list[0]?.spot, most(true), most(false), pain, added[0], added[1]];
    if (!row.every(Number.isFinite) || !(row[0] > 0 && row[1] > 0 && row[2] > 0)) throw new Error('NSE sent a file without the expected option figures');
    out[k] = [...row, next];
  }
  return out;
}

// NSE's count of open contracts by kind of trader: how many of foreign institutions' index futures are bought, in percent.
export const fiiPath = (day) => `/content/nsccl/fao_participant_oi_${day.slice(8)}${day.slice(5, 7)}${day.slice(0, 4)}.csv`;
export function readFii(text) {
  const rows = text.split(/\r?\n/).map((l) => l.split(',').map((c) => c.trim())), head = rows.find((r) => r[0] === 'Client Type'), row = rows.find((r) => r[0] === 'FII');
  const [long, short] = ['Future Index Long', 'Future Index Short'].map((n) => Number(row?.[head?.indexOf(n)]));
  if (!(long + short > 0)) throw new Error('NSE sent a file without the expected figures for foreign institutions');
  return Math.round((long / (long + short)) * 1000) / 10;
}

export function pcrOf(a) {
  a.pcr ??= { on: true, days: [], tried: 0 };
  const last = a.pcr.days[0]?.day ?? '9999';
  return { on: a.pcr.on, days: [...PCR_HISTORY.filter((d) => d.day < last), ...a.pcr.days].slice(-KEEP) };
}
export const pcrLast = (a) => pcrOf(a).days.at(-1).day;
export const pcrDue = (a, now) => pcrLast(a) < newestDay(now) && now - (a.pcr.tried ?? 0) > 15 * 60e3;

// The days still to fetch, oldest first; after a long break only the latest few.
export function pcrTodo(a, now) {
  const last = pcrLast(a), out = [];
  for (let d = newestDay(now); d > last && out.length < 5; d = before(d)) if (!weekend(d)) out.unshift(d);
  return out;
}

const change = ([now, prev]) => {
  const pct = Math.round((now / prev - 1) * 100);
  return `${now.toFixed(2)}, ${pct === 0 ? 'unchanged' : `${pct > 0 ? 'up' : 'down'} ${Math.abs(pct)}%`}`;
};
export function addPcr(a, found, now) {
  if (!found.length) return;
  a.pcr.days = [...a.pcr.days, ...found].slice(-KEEP);
  const d = found.at(-1), when = new Date(d.day).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  event(a, `PCR on ${when}: ${Object.entries(PCR_NAMES).map(([k, n]) => `${n} ${change(d[k])}`).join('; ')}`, now, !a.pcr.on);
}
