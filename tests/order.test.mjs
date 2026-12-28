import test from 'node:test';
import assert from 'node:assert/strict';
import { inOrder, orderAhead, orderDay, studiedOf, sumLeft, whyOf } from '../public/order.js';
import { buildWeek, RULES } from '../scripts/plan.mjs';
import { winterCalendar, at } from './fixtures/winter-week.mjs';

const K = '2027-01-20', T = (s, k = K) => at(k, s).getTime();
const it = (id, kind, a, b, x = {}) => ({ id, kind, title: x.title || id, at: T(a), end: T(b), time: `${a}–${b}`, ...x });
const day = { key: K, items: [
  { kind: 'event', title: 'MATH 102 LEC', at: T('12:00'), end: T('12:50'), time: '12:00–12:50' },
  it('rv-math-101-shells', 'review', '13:00', '13:40'),
  it('lc-math102-2027-01-20', 'block', '15:00', '15:15', { check: true, from: T('14:50') }),
  it('t9', 'block', '15:30', '17:00', { need: '2027-01-26' }),
  it('t2', 'block', '19:00', '20:00', { need: '2027-01-21' }),
  it('lp-enph131-2027-01-21-1', 'block', '20:15', '20:45', { need: '2027-01-21' }),
  { kind: 'task', id: 't2', title: 't2', at: T('23:59'), time: 'due 23:59' },
] };
const ids = (l) => l.map((i) => i.id);

test('the order follows deadlines, then today\'s lectures, then reviews, never the planned hour', () => {
  const want = ['t2', 'lp-enph131-2027-01-21-1', 'lc-math102-2027-01-20', 't9', 'rv-math-101-shells'];
  assert.deepEqual(ids(orderDay(day, { now: T('15:00') })), want);
  assert.deepEqual(ids(orderDay(day, { now: T('21:30') })), want);   // nothing turns "missed" late in the day
  assert.equal(ids(orderDay(day, { now: T('09:00') })).at(-1), 'lc-math102-2027-01-20');   // the lecture has not happened yet
});
test('recaps follow the lectures of the day, whatever slot each was given', () => {
  const d = { key: K, items: [it('lr-math101-2027-01-20', 'block', '11:00', '11:05', { from: T('10:50') }), it('lr-enph131-2027-01-20', 'block', '13:00', '13:05', { from: T('09:50') })] };
  for (const now of [T('08:00'), T('15:00'), T('12:00', '2027-01-18')]) assert.deepEqual(ids(orderDay(d, { now })), ['lr-enph131-2027-01-20', 'lr-math101-2027-01-20']);
});
test('each item says why it is there', () => {
  const why = Object.fromEntries(orderDay(day, { now: T('15:00') }).map((i) => [i.id, i.why]));
  assert.equal(why.t2, 'due tomorrow'); assert.equal(why['lp-enph131-2027-01-21-1'], 'lab tomorrow'); assert.equal(why.t9, 'due Tuesday'); assert.equal(why['rv-math-101-shells'], 'review');
  assert.equal(whyOf({ id: 'ms-math101-2027-02-10-find', need: '2027-02-10' }, K), 'midterm Feb 10');
});
test('time put in since the last sync comes off, across the parts of one to-do, older time does not', () => {
  const d = { key: K, items: [it('t5~20270120-1-90', 'block', '13:00', '14:30', { need: '2027-01-21' }), it('t5~20270120-2-90', 'block', '15:00', '16:30', { need: '2027-01-21' })] };
  const log = [{ i: 't5', s: T('08:00'), m: 60 }, { i: 't5', s: T('12:00'), m: 100 }];
  assert.deepEqual(orderDay(d, { now: T('14:00'), log, since: T('10:00') }).map((i) => i.left), [5, 80]);
  assert.equal(sumLeft(orderDay(d, { now: T('14:00') })), 180);
});
test('Today gets one thing first, the rest after it, and set times on their own', () => {
  const a = orderAhead(day, { now: T('11:00'), isDone: (i) => i.id === 't9' });
  assert.equal(a.act.id, 't2'); assert.equal(a.left, 4); assert.deepEqual(a.missed, []);
  assert.deepEqual(a.set.map((i) => i.title), ['MATH 102 LEC']);   // the due row of work already on the list is not repeated
  assert.equal(a.event.title, 'MATH 102 LEC');
  const wait = orderAhead({ key: K, items: day.items.slice(0, 3).filter((i) => i.kind !== 'review') }, { now: T('11:00') });
  assert.equal(wait.act, null); assert.equal(wait.todo.length, 1);
});
test('minutes studied are counted per day, and the old view is one switch away', () => {
  assert.deepEqual(studiedOf([{ s: T('08:00'), m: 50 }, { s: T('22:00', '2027-01-19'), m: 400 }, { s: T('10:00', '2027-01-18'), m: 60 }], T('12:00')), { today: 50, before: 180 });
  assert.ok(inOrder({}) && inOrder(null) && !inOrder({ dayMode: 'clock' }));
});

// ---------- the planner ----------
const task = (id, content, due, min) => ({ id, content, description: `Minutes: ${min}`, due: { date: due } });
const plan = (key, hm, x = {}) => buildWeek({ now: at(key, hm), calItems: winterCalendar().filter((i) => i.end >= at(key, hm) - 12 * 3600e3), tasks: [], grades: { courses: [] }, order: true, learned: { factor: () => 1, basis: () => null }, ...x });
const onDay = (w, n, id) => w.days[n].items.filter((i) => i.kind === 'block' && String(i.id).split('~')[0] === id);
const later = task('t1', 'ENGL 199 essay outline', '2027-01-16', 60);   // due on a Saturday, so no weekend comes first

test('work stays on today in the evening instead of jumping to tomorrow', () => {
  assert.equal(onDay(plan('2027-01-12', '18:40', { tasks: [later] }), 0, 't1').length, 1);
  assert.equal(onDay(plan('2027-01-12', '18:40', { tasks: [later], order: false }), 0, 't1').length, 0);
});
test('time already studied today uses up today, and a long yesterday makes today lighter; urgent work stays', () => {
  const two = [later, task('t2', 'CHEM 105 problem set', '2027-01-16', 60)], n = (studied, tasks = two) => plan('2027-01-12', '14:00', { tasks, studied }).days[0].items.filter((i) => /^t\d/.test(i.id || '') && i.kind === 'block').length;
  assert.equal(n({ today: 0, before: 0 }), 2); assert.equal(n({ today: 60, before: 0 }), 1); assert.equal(n({ today: 150, before: 0 }), 0);
  assert.equal(n({ today: 0, before: 200 }), 1); assert.equal(n({ today: 0, before: 360 }), 0);
  assert.match(plan('2027-01-12', '14:00', { studied: { today: 0, before: 360 } }).days[0].health, /studied 6 h yesterday, so today is lighter/);
  assert.equal(n({ today: 400, before: 400 }, [task('t1', 'ENGL 199 essay outline', '2027-01-13', 60)]), 1);
});
test('a finished part is not planned again, and parts keep their ids while the plan is rebuilt', () => {
  const big = [task('t1', 'ENGL 199 essay', '2027-01-16', 180)], blocks = (w) => w.days.flatMap((d) => d.items.filter((i) => i.kind === 'block' && /^t1/.test(i.id || '')));
  const a = blocks(plan('2027-01-12', '14:00', { tasks: big })); assert.equal(a.length, 2); assert.match(a[0].id, /^t1~20270112-1-90$/);
  assert.deepEqual(blocks(plan('2027-01-12', '14:40', { tasks: big })).map((i) => i.id), a.map((i) => i.id));
  const b = blocks(plan('2027-01-12', '15:00', { tasks: big, doneIds: [a[0].id] })); assert.equal(b.reduce((n, i) => n + (i.end - i.at) / 60e3, 0), 90);
});
test('the rules shown in the app match the way the day is planned', () => {
  assert.equal(plan('2027-01-12', '14:00').rulesList[0].id, 'order');
  assert.equal(plan('2027-01-12', '14:00', { order: false }).rulesList, RULES);
});
