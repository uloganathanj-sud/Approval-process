// Replays a stop / target / trailing stop over past daily candles.
import { indicators, leanAt, RULES } from './analysis.js';
import { newGuard, ratchet } from './protect.js';
const r2 = (n) => Math.round(n * 100) / 100;

// Daily candles do not show the order of moves within a day, so the stop is assumed to come first.
export function playExit(c, e, exit) {
  const entry = c[e].o, at = (pct) => entry * (1 + pct / 100);
  const g = newGuard({
    stop: at(-exit.stop), target: exit.target == null ? null : at(exit.target),
    step: exit.step == null ? null : (entry * exit.step) / 100, move: exit.move == null ? null : (entry * exit.move) / 100,
  }, entry);
  const done = (price, end, open = false) => ({ pct: (price / entry - 1) * 100 - RULES.costPct, end, open });
  for (let d = e; d < c.length; d++) {
    if (c[d].l <= g.stop) return done(Math.min(c[d].o, g.stop), d);
    if (g.target != null && c[d].h >= g.target) return done(Math.max(c[d].o, g.target), d);
    // The high comes before the close, so a close under the raised stop means it was crossed.
    if (ratchet(g, c[d].h) && c[d].c <= g.stop) return done(g.stop, d);
  }
  return done(c.at(-1).c, c.length - 1, true);
}

function run(c, signal, exit) {
  const pcts = [];
  let growth = 1;
  for (let i = 200; i < c.length - 1; i++) {
    if (!signal(i)) continue;
    const t = playExit(c, i + 1, exit);
    pcts.push(t.pct);
    growth *= 1 + t.pct / 100;
    i = t.end - 1;
  }
  const n = pcts.length;
  return {
    trades: n, winPct: n ? Math.round((pcts.filter((p) => p > 0).length / n) * 100) : null,
    avgPct: n ? r2(pcts.reduce((a, b) => a + b, 0) / n) : null, worstPct: n ? r2(Math.min(...pcts)) : null, totalPct: r2((growth - 1) * 100),
  };
}

// entry: TREND buys on the app's "may rise" signal, ALWAYS buys again straight after each sale.
export function backtest(c, { entry, stop, target, step, move }) {
  if (c.length < 260) return null;
  const ind = indicators(c);
  const signal = entry === 'TREND' ? (i) => leanAt(c, ind, i) === 'UP' : () => true;
  return {
    from: c[201].t, to: c.at(-1).t,
    fixed: run(c, signal, { stop, target, step: null, move: null }),
    trailing: step == null ? null : run(c, signal, { stop, target, step, move }),
    trailingNoTarget: step == null || target == null ? null : run(c, signal, { stop, target: null, step, move }),
    holdPct: r2((c.at(-1).c / c[201].o - 1) * 100 - RULES.costPct),
  };
}
