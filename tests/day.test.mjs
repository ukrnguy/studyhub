import test from 'node:test';
import assert from 'node:assert/strict';
import { niceName, dayAhead, dayFit, dueNext, matchLight, isLight } from '../public/day.js';

const T = (s) => Date.parse(`2027-01-20T${s}:00-06:00`);
const it = (kind, a, b, title, id) => ({ kind, at: T(a), end: T(b || a), title, id, time: `${a}–${b}` });
const items = [
  it('event', '09:00', '09:50', 'EN PH 131 LEC'), it('block', '11:15', '11:30', 'Check: EN PH 131 lecture', 'lc-1'), it('meal', '11:30', '12:00', 'Lunch'),
  it('event', '12:00', '12:50', 'MATH 102 LEC'), it('block', '15:00', '16:00', 'MATH 102 lab prep', 'b1'), it('meal', '18:00', '18:30', 'Dinner'), it('block', '19:30', '20:30', 'Assignment 2', 'b2'),
];
const none = () => false;

test('names read as words', () => {
  assert.equal(niceName('EN PH 131 LEC'), 'EN PH 131 lecture');
  assert.equal(niceName('Check: MATH 101 lecture'), 'MATH 101 lecture check');
  assert.equal(niceName('Review: CHEM 105 · Reaction rates'), 'CHEM 105: Reaction rates');
  assert.equal(niceName('MATH 102 lab prep (part 1 of 2)'), 'MATH 102 lab prep (part 1 of 2)');
});

test('today leads with the next class and one thing to do, and never drops missed work', () => {
  const a = dayAhead(items, T('11:20'), none);
  assert.equal(a.event.title, 'MATH 102 LEC'); assert.equal(a.act.id, 'lc-1'); assert.equal(a.left, 3);
  const b = dayAhead(items, T('13:00'), none);   // the check was missed and the next slot is two hours off
  assert.equal(b.act.id, 'lc-1');
  const c = dayAhead(items, T('14:45'), none);   // lab prep starts soon, the missed check stays in the list
  assert.equal(c.act.id, 'b1'); assert.ok(c.rows.some((i) => i.id === 'lc-1'));
  const d = dayAhead(items, T('17:00'), (i) => i.id !== 'b2');
  assert.equal(d.act.id, 'b2'); assert.equal(d.event, null); assert.ok(isLight(d));
});

test('free time leaves out classes and meals, and work sits in its gap', () => {
  const f = dayFit({ key: '2027-01-20', items }, T('11:20'), none, true);
  assert.equal(f.work, 135);
  assert.equal(f.free, 10 + 310 + 210);
  assert.deepEqual(f.segs.filter((s) => s.gap).map((s) => s.items.length), [1, 1, 1]);
  const tomorrow = dayFit({ key: '2027-01-21', items: [] }, T('11:20'), none, false);
  assert.equal(tomorrow.free, 14 * 60);
});

test('late in the evening nothing is negative and late work still shows', () => {
  const f = dayFit({ key: '2027-01-20', items: [it('block', '22:15', '22:45', 'Late', 'z')] }, T('22:20'), none, true);
  assert.equal(f.free, 0); assert.equal(f.segs.filter((s) => s.gap).flatMap((s) => s.items).length, 1);
});

test('due dates group by day, soonest first, past ones left out', () => {
  const d = dueNext([{ title: 'b', due: '2027-01-26' }, { title: 'old', due: '2027-01-19' }, { title: 'a', due: '2027-01-21' }, { title: 'a2', due: '2027-01-21' }, { title: 'none' }], '2027-01-20');
  assert.deepEqual(d.map((x) => [x.days, x.items.length]), [[1, 2], [6, 1]]);
});

test('footage matches the light, and falls back when too few clips fit', () => {
  const c = ['cockpit', 'falconheavy', 'artemis', 'turbines'].map((id) => ({ id }));
  assert.deepEqual(matchLight(c, 'day').map((x) => x.id), ['cockpit', 'falconheavy']);
  assert.deepEqual(matchLight(c, 'dusk').map((x) => x.id), ['artemis', 'turbines']);
  assert.equal(matchLight(c, 'night').length, 4);
});
