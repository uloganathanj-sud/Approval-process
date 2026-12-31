// Stands in for fetch: the phone itself makes the request, because a page may not read Yahoo's answers.
/* global Android */
const waiting = new Map();
let next = 1;
window.paperNet = (id, answer) => {
  const done = waiting.get(id), cut = answer.indexOf('|'), code = Number(answer.slice(0, cut)), text = answer.slice(cut + 1);
  waiting.delete(id);
  if (!done) return;
  if (code === 0) done.no(new Error(text));
  else done.ok({ ok: code === 200, status: code, unpacked: true, text: async () => text, json: async () => JSON.parse(text) });
};
export const nativeFetch = (url) => new Promise((ok, no) => { waiting.set(next, { ok, no }); Android.get(next++, url); });
export const noTimeout = () => undefined;
