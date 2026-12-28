import test from 'node:test';
import assert from 'node:assert/strict';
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
  assert.deepEqual(name('2027-03-10T18:00:00Z'), name('2027-01-10T18:00:00Z'));
  assert.notDeepEqual(name('2027-03-10T18:00:00Z'), name('2026-11-10T18:00:00Z'));
});
