// Runs the app inside Google Apps Script. gas/build.mjs turns this into gas/dist/Code.gs.
/* global HtmlService, PropertiesService, LockService, ScriptApp, MailApp, Session */
import * as app from '../app.js';
import { quote } from './market.js';
import { OrderError } from '../engine.js';

// The account is kept in script properties, which hold up to 9 KB each, so it is split up.
const PART = 2900;
function load() {
  const p = PropertiesService.getScriptProperties().getProperties();
  let text = '';
  for (let i = 0; i < Number(p.parts || 0); i++) text += p[`a${i}`];
  return text ? JSON.parse(text) : {};
}
function save(account) {
  // Properties hold 500 KB in all; the oldest finished orders go first.
  if (account.orders.length > 600) account.orders = account.orders.filter((o, i) => i < 600 || o.status === 'PENDING');
  if (account.auto.trades.length > 200) account.auto.trades = account.auto.trades.filter((t, i) => i < 200 || t.status !== 'CLOSED');
  const text = JSON.stringify(account), out = {};
  let n = 0;
  for (let i = 0; i < text.length; i += PART) out[`a${n++}`] = text.slice(i, i + PART);
  out.parts = String(n);
  PropertiesService.getScriptProperties().setProperties(out);
}

// Only one change at a time: the page and the minute timer share one account.
function locked(work) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(25e3)) throw new OrderError('The app is busy. Try again in a moment.');
  try { return work(app.open(load(), save)); } finally { lock.releaseLock(); }
}

const READ_ONLY = ['GET /api/ideas', 'GET /api/search', 'GET /api/chart', 'GET /api/backtest', 'GET /api/options', 'GET /api/scores', 'GET /api/rank', 'GET /api/spark', 'GET /api/movers'];

export function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index').setTitle('Paper Trading').addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

export function api(json) {
  try {
    const { name, query, body } = JSON.parse(json);
    if (!Object.prototype.hasOwnProperty.call(app.routes, name)) throw new OrderError('Not found');
    const run = () => app.routes[name]({ get: (k) => query[k] ?? null }, body ?? {});
    let data;
    if (READ_ONLY.includes(name)) { app.open(load(), save); data = run(); } else data = locked(run);
    return JSON.stringify({ data });
  } catch (e) {
    if (e instanceof OrderError) return JSON.stringify({ error: e.message });
    console.error(e);
    return JSON.stringify({ error: `Could not get market data: ${e.message}` });
  }
}

function marketHours() {
  const t = new Date(Date.now() + 5.5 * 3600e3), m = t.getUTCHours() * 60 + t.getUTCMinutes();
  if (t.getUTCDay() < 1 || t.getUTCDay() > 5) return false;
  if (m >= 555 && m <= 932) return true;
  if (m < 540 || m > 1412) return false;
  app.open(load(), save);
  return app.late();
}

// Every minute: limit orders, stops, targets, alerts and auto trading, with the page closed too.
export function tick() {
  app.open(load(), save);
  const news = app.news();
  const open = marketHours();
  if (!open && !news) return;
  let last = 0;
  const due = locked((a) => {
    last = a.nextId;
    if (news) app.pcr();
    if (!open || !app.following()) return false;
    app.state(false);
    return app.scanDue() && app.state().open;
  });
  if (due) { const { list } = app.ideas(); locked(() => app.act(list)); }
  const said = app.open(load(), save).events.filter((e) => e.id >= last && !e.quiet);
  if (said.length) MailApp.sendEmail(Session.getEffectiveUser().getEmail(), `Paper Trading: ${said[0].text}`, said.map((e) => e.text).reverse().join('\n'));
}

// Run once by hand after pasting the files.
export function setup() {
  for (const t of ScriptApp.getProjectTriggers()) if (t.getHandlerFunction() === 'tick') ScriptApp.deleteTrigger(t);
  ScriptApp.newTrigger('tick').timeBased().everyMinutes(1).create();
  const q = quote('RELIANCE.NS');
  console.log(`Ready. RELIANCE is at ₹${q.price}. Emails go to ${Session.getEffectiveUser().getEmail()}. Now choose Deploy > New deployment.`);
}
