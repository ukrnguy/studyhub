import test from 'node:test';
import assert from 'node:assert/strict';
import { COLD, answersMatch, coldPhase, coldWeek, markCold, numbersIn, pickCold, sentence, setFor } from '../public/cold.js';
import { coldData, drillPool, winterPool } from '../scripts/cold.mjs';
import { buildWeek, topicKey } from '../scripts/plan.mjs';
import { addToBank, readLectures } from '../scripts/bank.mjs';
import { orderDay } from '../public/order.js';
import { nextStep, noon } from '../public/review.js';
import { winterCalendar, at } from './fixtures/winter-week.mjs';

const THU = '2027-01-14', drills = drillPool(), ms = (d, h = '12:00') => at(d, h).getTime();
const pick = (x = {}) => pickCold({ key: THU, winter: [], drills, log: {}, ...x });

// ---------- the stored problems ----------
test('every stored problem has marks that add up, a source and a version with new numbers', () => {
  assert.ok(drills.length >= 14);
  for (const p of drills) {
    for (const v of [p, p.alt]) { assert.ok(v.q && v.a, p.id); assert.equal(v.scheme.reduce((n, l) => n + l.m, 0), p.marks, p.id); assert.ok(v.scheme.every((l) => l.t && !/\.\.\.$/.test(l.t)), p.id); }
    assert.notEqual(p.q, p.alt.q);
    if (p.num.length) { assert.ok(answersMatch(p.a, p.num), `${p.id} ${p.a}`); assert.ok(answersMatch(p.alt.a, p.alt.num), `${p.id} alt ${p.alt.a}`); assert.ok(!answersMatch(p.a, p.alt.num), p.id); }
  }
  assert.ok(drills.filter((p) => p.easy).length >= 4);
});

// ---------- what is in a set ----------
test('a full set opens with one he can probably do, then one to three others, within 22 minutes', () => {
  const s = pick();
  assert.ok(s[0].easy); assert.ok(s.length >= 2 && s.length <= 4);
  assert.ok(s.reduce((n, p) => n + p.min, 0) <= COLD.full - COLD.check);
  assert.equal(new Set(s.map((p) => p.group)).size > 1, true);
});
test('the short version is only the first problem, and it fits in six minutes', () => {
  const s = setFor(pick(), COLD.short); assert.equal(s.length, 1); assert.ok(s[0].min <= COLD.short);
  assert.equal(setFor(pick(), COLD.full).length, pick().length);
});
test('four weeks of sets never repeat a problem', () => {
  const log = {}, seen = [];
  for (let w = 0; w < 4; w++) { const s = pick({ log }); assert.ok(s.length >= 2, `week ${w}`); seen.push(...s.map((p) => p.id)); log[`cs-${w}`] = { at: ms(THU) + w * 7 * 864e5, items: s.map((p) => ({ p: p.id, s: p.marks, m: p.marks })) }; }
  assert.equal(new Set(seen).size, seen.length);
});
test('a missed problem comes back once, days later, with new numbers', () => {
  const p = drills.find((x) => !x.easy), miss = { at: ms('2027-01-14'), items: [{ p: p.id, s: 1, m: p.marks }] };
  const back = pick({ key: '2027-01-21', log: { a: miss } }).find((x) => x.id === p.id);
  assert.ok(back && back.back); assert.equal(back.q, p.alt.q); assert.equal(back.a, p.alt.a);
  assert.equal(pick({ key: '2027-01-16', log: { a: miss } }).some((x) => x.id === p.id), false);   // too soon
  const again = { at: ms('2027-01-21'), items: [{ p: p.id, s: 0, m: p.marks, back: 1 }] };
  assert.equal(pick({ key: '2027-01-28', log: { a: miss, b: again } }).some((x) => x.id === p.id), false);   // no loop
});
test('a drill question he already answered in Finals Mode is left out', () => {
  const [pack, q] = drills[0].id.split('/'), pool = drillPool({ [pack]: { [q]: { s: 2 } } });
  assert.ok(!pool.some((p) => p.id === drills[0].id));
});
const line = (day, topic, kind, text) => `2027-01-${day} | CHEM 105 | ${topic} | ${kind} | ${text}`;
const lec = (day, topic) => [line(day, topic, 'TYPE', 'practice'), line(day, topic, 'QUESTION', `${topic}? | a | b | c | d | B | because`), line(day, topic, 'PRACTICE', `${topic} problem | 0.25 mol/L | 1) set up 2) plug in 3) solve`), line(day, topic, 'AGAIN', `${topic} other numbers | 0.40 mol/L | 1) set up 2) plug in 3) solve`)];
const bank = addToBank(null, readLectures([...lec('05', 'Rate laws'), ...lec('12', 'Half life')], [], { from: '2027-01-04', to: '2027-02-28' }), ms('2027-01-13')).bank;
test('winter problems come in once their topic is a week old, ahead of the CHEM 103 ones, with their second version', () => {
  const w = winterPool(bank, THU); assert.deepEqual(w.map((p) => p.topic), ['Rate laws']);
  assert.equal(w[0].alt.a, '0.40 mol/L'); assert.equal(w[0].k, topicKey('CHEM 105', 'Rate laws')); assert.equal(w[0].marks, 3);
  assert.ok(pick({ winter: w }).some((p) => p.k)); assert.equal(winterPool(bank, '2027-01-21').length, 2);
});
test('a missed winter problem without a second version is not shown again with the same numbers', () => {
  const w = winterPool(bank, THU).map((p) => ({ ...p, alt: null })), log = { a: { at: ms('2027-01-14'), items: [{ p: w[0].id, s: 0, m: 3 }] } };
  assert.ok(!pick({ key: '2027-01-21', winter: w, log }).some((p) => p.id === w[0].id));
});

// ---------- which weeks ----------
const week = (now, x = {}) => coldWeek({ now: ms(...now), lectures: ['2027-01-07', '2027-01-14', '2027-01-21', '2027-01-28', '2027-02-04'].map((d) => ({ key: d, end: ms(d, '10:50') })), done: {}, mids: [], exams: [], weeks: [], ...x });
test('it starts January 14, waits until Sunday night, then it is gone', () => {
  assert.deepEqual(week(['2027-01-07', '12:00']).map((w) => w.id), ['cs-2027-01-14']);
  for (const d of ['2027-01-14', '2027-01-15', '2027-01-17']) assert.equal(week([d, '20:00'])[0].id, 'cs-2027-01-14', d);
  assert.deepEqual(week(['2027-01-18', '08:00']).map((w) => w.id), ['cs-2027-01-21']);
});
test('a finished one is not offered again, and it never stacks up', () => {
  assert.deepEqual(week(['2027-01-15', '08:00'], { done: { 'cs-2027-01-14': 1 } }).map((w) => w.id), ['cs-2027-01-21']);
  assert.ok(week(['2027-01-17', '08:00']).length <= 2);
});
test('no lecture that Thursday, a midterm within a week, or finals close by: no Cold Start', () => {
  assert.deepEqual(week(['2027-01-14', '12:00'], { lectures: [] }), []);
  const mids = (date) => ({ mids: [{ code: 'MATH 101', date }] });
  assert.ok(!week(['2027-01-14', '12:00'], mids('2027-01-20')).some((w) => w.key === THU));
  assert.ok(!week(['2027-01-16', '12:00'], mids('2027-01-15')).some((w) => w.key === THU));   // written on the Friday, still off on Saturday
  assert.ok(week(['2027-01-14', '12:00'], mids('2027-01-25')).some((w) => w.key === THU));
  assert.ok(!week(['2027-01-14', '12:00'], { exams: [{ date: '2027-02-01' }] }).some((w) => w.key === THU));
});
test('two empty weeks in a row make the next one short', () => {
  const x = { weeks: ['cs-2027-01-14', 'cs-2027-01-21'] };
  assert.equal(week(['2027-01-28', '12:00'], x)[0].short, true);
  assert.equal(week(['2027-01-28', '12:00'], { ...x, done: { 'cs-2027-01-21': 5 } })[0].short, false);
});

// ---------- the run ----------
test('the last three minutes are for checking, and it stops by itself at 25', () => {
  const run = { start: 0, min: 25, check: 3 };
  assert.equal(coldPhase(run, 21 * 60e3).p, 'work'); assert.equal(coldPhase(run, 22 * 60e3).p, 'check');
  const over = coldPhase(run, 3 * 3600e3); assert.equal(over.p, 'mark'); assert.equal(over.stop, 25 * 60e3); assert.equal(over.pct, 100);
  assert.equal(coldPhase(run, 12.5 * 60e3).pct, 50);
});
test('typed answers are read as numbers, whichever way they are written', () => {
  assert.deepEqual(numbersIn('−1267 kJ, 6.2×10^6 L, 6.67e14, $4.69\\times10^5$, 1,500'), [-1267, 6.2e6, 6.67e14, 4.69e5, 1500]);
  assert.ok(answersMatch('about 452 K', [453])); assert.ok(!answersMatch('380 K', [453])); assert.ok(!answersMatch('1.184', [1.184, 1.799])); assert.ok(!answersMatch('453', []));
});
const three = () => pick().slice(0, 3);
test('leaving early marks what he worked on, an empty one counts as a miss, and the one just opened is let go', () => {
  const set = three(), run = { set, typed: { [set[0].id]: '3' }, seen: 3, start: 0, stop: 9 * 60e3, min: 25 };
  const r = markCold(run, { ticks: { [set[0].id]: set[0].scheme.map(() => true) }, why: {} }, 99);
  assert.equal(r.items.length, 2); assert.equal(r.total, set[0].marks + set[1].marks); assert.equal(r.score, set[0].marks); assert.equal(r.used, 9);
  assert.equal(r.items[0].a, '3'); assert.equal(r.items[1].s, 0);
});
test('only winter topics go into the review record, with no run id, so nothing is earned from it', () => {
  const w = { ...winterPool(bank, THU)[0] }, set = [three()[0], w], r = markCold({ set, typed: { [w.id]: '7' }, seen: 2, start: 0, stop: 60e3, min: 25 }, { ticks: {}, why: { [w.id]: 'slip' } }, 99);
  const recs = Object.values(r.quiz); assert.equal(recs.length, 1); assert.equal(recs[0].k, w.k); assert.equal(recs[0].s, 'cold'); assert.equal(recs[0].ok, false); assert.equal(recs[0].w, 'slip'); assert.equal(recs[0].r, undefined);
});
test('the result is one plain sentence, honest and kind', () => {
  const it = (s, m, w) => ({ s, m, ...(w ? { w } : {}) });
  assert.equal(sentence([it(1, 4, 'slip'), it(2, 5, 'slip'), it(1, 3, 'forgot')]), '4 of 12. Found today, not in the midterm. Two of the misses have the same cause: a slip.');
  assert.equal(sentence([it(4, 4), it(5, 5)]), '9 of 9. All of it held with your notes closed.');
  for (const t of [sentence([it(0, 4)]), sentence([it(3, 4)])]) assert.ok(!/last time|streak|!|fail/i.test(t));
});

// ---------- in the review rules ----------
test('a problem missed cold waits for its own return before the daily reviews bring it, and a right one counts', () => {
  const miss = { at: noon(THU), ok: false, k: 'x', s: 'cold', w: 'idea' }, st = nextStep([miss], ['prac'], noon('2027-01-05'), noon(THU));
  assert.equal(st.miss, true); assert.equal(st.due, noon('2027-01-22'));
  assert.equal(nextStep([{ at: noon(THU), ok: true, k: 'x', s: 'cold' }], ['prac'], noon('2027-01-05'), noon(THU)).clean, 1);
});

// ---------- in the plan ----------
const task = (id, content, due, min) => ({ id, content, description: `Minutes: ${min}`, due: { date: due } });
const plan = (key, hm, x = {}) => buildWeek({ now: at(key, hm), calItems: winterCalendar(4).filter((i) => i.end >= at(key, hm) - 12 * 3600e3), tasks: [], grades: { courses: [] }, order: true, learned: { factor: () => 1, basis: () => null }, cold: { on: true, weeks: [{ id: `cs-${THU}`, key: THU, from: ms(THU, '10:50'), short: false }] }, ...x });
const cs = (w) => w.days.flatMap((d) => d.items.filter((i) => /^cs-/.test(i.id || '')).map((i) => ({ ...i, day: d.key })));
test('it goes on Thursday after the lecture, for 25 minutes', () => {
  const [i, ...rest] = cs(plan('2027-01-13', '08:00')); assert.equal(rest.length, 0);
  assert.equal(i.day, THU); assert.equal(i.min, 25); assert.equal(i.from, ms(THU, '10:50')); assert.ok(i.at >= i.from); assert.ok(i.check && i.recap);
});
test('missed on Thursday, it waits on the next days until Sunday', () => {
  for (const d of ['2027-01-15', '2027-01-16', '2027-01-17']) assert.equal(cs(plan(d, '09:00'))[0].day, d);
  assert.equal(cs(plan('2027-01-17', '21:50')).length, 1);   // still there on Sunday night
});
test('a heavy week shrinks it to six minutes, and no homework moves for it', () => {
  const tasks = [task('a', 'MATH 101 assignment', '2027-01-18', 300), task('b', 'EN PH 131 assignment', '2027-01-18', 300), task('c', 'CHEM 105 problem set', '2027-01-16', 200)];
  const w = plan('2027-01-14', '08:00', { tasks }), i = cs(w)[0]; assert.equal(i.min, 6);
  const work = (x) => x.days.flatMap((d) => d.items.filter((t) => t.kind === 'block' && /^[abc](~|$)/.test(t.id)).map((t) => [t.id, t.at]));
  assert.deepEqual(work(w), work(plan('2027-01-14', '08:00', { tasks, cold: { on: true, weeks: [] } })));
  assert.equal(cs(plan('2027-01-14', '08:00'))[0].min, 25);
});
test('from January 14 it replaces the longer review blocks; before that, or switched off, they stay', () => {
  const extra = { topics: ['Kinetics', 'Rates', 'Orders'].map((topic) => ({ course: 'CHEM 105', topic, taught: 'Jan 5', last: null, error: '' })), grades: { courses: [], winter: ['CHEM 105'] } };
  const rv = (w) => w.days.filter((d) => d.key >= THU).flatMap((d) => d.items).filter((i) => i.kind === 'review').length;
  assert.equal(rv(plan('2027-01-18', '08:00', { ...extra, cold: { on: true, weeks: [] } })), 0);
  assert.ok(rv(plan('2027-01-18', '08:00', { ...extra, cold: { on: false, weeks: [] } })) > 0);
  assert.ok(plan('2027-01-11', '08:00', { ...extra, cold: { on: true, weeks: [] } }).days.filter((d) => d.key < THU).flatMap((d) => d.items).some((i) => i.kind === 'review'));
});
test('in the day\'s order, anything due within two days goes first, later work after it', () => {
  const b = (id, x) => ({ kind: 'block', id, title: id, at: ms(THU, '13:00'), end: ms(THU, '14:00'), ...x }), now = ms(THU, '15:00');
  const ids = (items) => orderDay({ key: THU, items }, { now }).map((i) => i.id), c = b(`cs-${THU}`, { min: 25 });
  assert.deepEqual(ids([c, b('far', { need: '2027-01-19' })]), [`cs-${THU}`, 'far']);
  assert.deepEqual(ids([c, b('far', { need: '2027-01-19' }), b('two', { need: '2027-01-16' })]), ['two', `cs-${THU}`, 'far']);
});

// ---------- in the sync ----------
const sync = (now, x = {}) => coldData({ now: ms(...now), calItems: winterCalendar(6), controls: {}, bank, mids: [], exams: [], prev: {}, drills, ...x });
test('the set is chosen on the Thursday and then stays the same until it is done', () => {
  assert.equal(sync(['2027-01-13', '12:00']).doc.id, '');
  const a = sync([THU, '08:00']); assert.equal(a.doc.id, `cs-${THU}`); assert.ok(a.doc.set.length >= 2);
  const b = sync(['2027-01-16', '08:00'], { prev: { cold: a.state }, bank: null }); assert.deepEqual(b.doc.set, a.doc.set);
  assert.deepEqual(a.state.weeks, [`cs-${THU}`]);
});
test('switched off, nothing is offered', () => { const s = sync([THU, '08:00'], { controls: { cs: { off: true } } }); assert.equal(s.plan.on, false); assert.deepEqual(s.plan.weeks, []); assert.equal(s.doc.id, ''); });
