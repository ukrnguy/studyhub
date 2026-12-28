import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { torqueState, torqueTalk } from '../public/render.js';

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
