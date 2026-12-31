import test from 'node:test';
import assert from 'node:assert/strict';
import { readPcr, readFii, newestDay, pcrOf, pcrTodo, pcrDue, addPcr, pcrPath, fiiPath } from '../pcr.js';
import { PCR_HISTORY } from '../pcr-history.js';

const HEAD = 'TradDt,FinInstrmTp,TckrSymb,XpryDt,StrkPric,OptnTp,UndrlygPric,OpnIntrst,ChngInOpnIntrst';
const line = (name, ends, strike, type, open, change, kind = 'IDO') => `2026-12-31,${kind},${name},${ends},${strike},${type},100,${open},${change}`;
const both = (n) => [line(n, '2027-01-05', 90, 'PE', 300, 100), line(n, '2027-01-05', 100, 'CE', 50, 0), line(n, '2027-01-05', 110, 'CE', 150, -50),
  line(n, '2027-01-12', 100, 'PE', 100, 100), line(n, '2027-01-12', 100, 'CE', 200, 0)];
const file = [HEAD, ...both('NIFTY'), ...both('BANKNIFTY'), line('NIFTY', '2026-12-31', 100, 'PE', 9999, 0), line('NIFTY', '2027-01-05', 0, 'XX', 9999, 0, 'IDF')].join('\n');
const at = (s) => Date.parse(s + '+05:30');

test('reads the ratio, the day before, the strikes and max pain, without contracts that ended that day', () => {
  const d = readPcr(file, '2026-12-31');
  assert.deepEqual(d.NIFTY, [1, 0.444, 100, 110, 90, 90, -50, 200, '2027-01-05']);
  assert.throws(() => readPcr(HEAD, '2026-12-31'), /without the expected/);
  assert.throws(() => readPcr(file, '2026-12-30'), /without the expected/);
});
test('reads the share of bought index futures of foreign institutions', () => {
  assert.equal(readFii('title\nClient Type,Future Index Long,Future Index Short\nDII,1,1\nFII,20,80\n'), 20);
  assert.throws(() => readFii('<html>'), /foreign institutions/);
});
test('expects a file from 7:20 pm on weekdays', () => {
  assert.equal(newestDay(at('2026-12-31T19:19')), '2026-12-30');
  assert.equal(newestDay(at('2026-12-31T19:21')), '2026-12-31');
  assert.equal(newestDay(at('2027-01-04T10:00')), '2027-01-01');
  assert.match(pcrPath('2026-12-31'), /_20261231_/);
  assert.match(fiiPath('2026-12-31'), /_31122026\.csv$/);
});
test('looks for missing days once in a while and tells about the newest', () => {
  const a = { events: [], nextId: 1 }, now = at('2027-01-05T21:00'), row = [1.1, 1, 100, 110, 90, 100, 1, 2, '2027-01-05'];
  assert.equal(pcrOf(a).days.at(-1).day, PCR_HISTORY.at(-1).day);
  assert.deepEqual(pcrTodo(a, now), ['2026-12-31', '2027-01-01', '2027-01-04', '2027-01-05']);
  assert.equal(pcrDue(a, now), true);
  a.pcr.tried = now;
  assert.equal(pcrDue(a, now + 60e3), false);
  addPcr(a, [{ day: '2027-01-05', NIFTY: row, BANKNIFTY: [0.9, 1, ...row.slice(2)] }], now);
  assert.equal(a.events[0].text, 'PCR on 5 Jan: Nifty 1.10, up 10%; Bank Nifty 0.90, down 10%');
  assert.equal(a.events[0].quiet, false);
  assert.equal(pcrDue(a, now + 3600e3), false);
  a.pcr.on = false;
  addPcr(a, [{ day: '2027-01-06', NIFTY: row, BANKNIFTY: row }], now);
  assert.equal(a.events[0].quiet, true);
  assert.equal(pcrOf(a).days.length, 65);
});
