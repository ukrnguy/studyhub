import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { torqueHat, torqueState, torqueTalk } from '../public/render.js';

const NOW = Date.parse('2027-03-10T18:00:00Z');
const st = (controls = {}, alerts = []) => ({ controls, drill: {}, data: { week: { days: [] }, alerts: { items: alerts }, sessions: { items: [] } } });

test('he does not celebrate a bad mark', () => {
  const mark = (detail) => torqueTalk(st({}, [{ tag: 'grade', at: NOW - 1000, body: 'MATH 101 Quiz 3', detail }]), NOW, 'grades').emote;
  assert.equal(mark('Below 70%, so it goes on the review list.'), 'nod');
  assert.equal(mark(undefined), 'celebrate');
});
test('a hat once earned stays earned, even when the month asks for more hours later', () => {
  assert.equal(torqueState(st(), NOW).unlocked, false);
  assert.equal(torqueState(st({ tq: { won: { '2027-03': true } } }), NOW).unlocked, true);
});
test('a month without an item of its own keeps the newest one, not the first', () => {
  const name = (iso) => torqueState(st(), Date.parse(iso)).item;
  assert.equal(name('2027-07-10T18:00:00Z'), name('2027-04-10T18:00:00Z'));
  assert.notEqual(name('2027-07-10T18:00:00Z'), name('2026-11-10T18:00:00Z'));
});
test('every month of the term has its own hat, under the same name on the page and on his head', () => {
  const src = ['torque.js', 'torque-hats.js'].map((f) => readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8')).join('\n');
  const drawn = Object.fromEntries([...src.matchAll(/'(\d{4}-\d{2})': \{ name: '((?:[^'\\]|\\.)*)', make/g)].map((m) => [m[1], m[2].replace(/\\'/g, "'")]));
  const names = ['2027-01', '2027-02', '2027-03', '2027-04'].map((m) => torqueState(st(), Date.parse(`${m}-10T18:00:00Z`)).item);
  assert.equal(new Set(names).size, 4);
  for (const [m, n] of Object.entries(drawn)) assert.equal(torqueState(st(), Date.parse(`${m}-10T18:00:00Z`)).item, n);
  assert.equal(Object.keys(drawn).length, 6);
});
test('a hat goes on now and then: more often with little to do, not on a busy day unless he is charged, never at a bad moment', () => {
  const hats = ['2027-01', '2027-02', '2027-03'], day = Date.parse('2027-03-10T06:00:00Z'), H = 3600e3;
  // the share of a hundred days' daytime slots with a hat on
  const share = (min, ts, week = {}) => {
    let on = 0, n = 0; const seen = new Set();
    for (let d = 0; d < 100; d++) for (let h = 9; h < 21; h += 0.75) {
      const now = day + d * 24 * H + h * H, key = new Date(now - 6 * H).toISOString().slice(0, 10);
      const s = st(); s.data.week = { days: [{ key, items: min ? [{ kind: 'block', id: 'b', min }] : [] }], ...week };
      const hat = torqueHat(s, now, hats, { mood: 'steady', ...ts }); n++; if (hat) { on++; seen.add(hat); }
    }
    return [on / n, seen.size];
  };
  const bored = share(30), playful = share(300, { mood: 'full' });
  assert.ok(bored[0] > 0.3 && bored[0] < 0.5, `bored ${bored[0]}`); assert.ok(playful[0] > 0.12 && playful[0] < 0.28, `playful ${playful[0]}`);
  assert.equal(bored[1], 3);
  for (const x of [share(300), share(0, { night: true }), share(0, { exam: true }), share(0, { mood: 'low' }), share(0, {}, { overdue: [{ id: 'o' }] })]) assert.equal(x[0], 0);
  assert.equal(torqueHat(st(), NOW, []), '');
});
