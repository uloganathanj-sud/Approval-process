// Runs the app inside the Android web view. See Engine.java for the other side of "Android".
/* global Android */
import * as app from '../app.js';
import { OrderError } from '../engine.js';

const saved = Android.load();
const account = () => current;
let current = app.open(saved ? JSON.parse(saved) : {}, keep);
function keep(a) {
  current = a;
  if (!Android.save(JSON.stringify(a))) throw new OrderError('The phone could not save this. Free some storage and try again.');
}

// Tells the phone about news once, and whether to keep watching with the screen off.
function after() {
  const a = account(), news = a.events.filter((e) => e.id > (a.notified ?? 0) && !e.quiet);
  if (news.length) {
    a.notified = a.events[0].id;
    keep(a);
    news.reverse().forEach((e) => Android.notify(e.text));
  }
  Android.watch(app.following(), app.late());
  const n = app.newsState();
  Android.news(n.on, n.day);
}

window.paperApi = async (name, query, body) => {
  try {
    return await app.routes[name](query, body);
  } catch (e) {
    throw e instanceof OrderError ? e : new Error(`Could not get market data: ${e.message}`);
  } finally { after(); if (name === 'POST /api/auto') window.paperTick(); }
};

// The phone asks for this in the evening, with the screen off too; see NewsService.java.
let asking = false;
window.paperNews = async () => {
  if (asking) return;
  asking = true;
  try { if (app.news()) await app.pcr(); } catch (e) { console.error(e); } finally { asking = false; after(); Android.newsDone(); }
};

let started = 0;
window.paperTick = async () => {
  // A check that hangs, for example on a lost connection, must not block the later ones for good.
  if (Date.now() - started < 120e3 || !app.following()) return;
  started = Date.now();
  try {
    await app.state(false);
    if (app.scanDue() && (await app.state()).open) await app.act((await app.ideas()).list);
  } catch (e) { console.error(e); } finally { started = 0; after(); }
};
after();
