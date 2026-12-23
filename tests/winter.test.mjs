import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { codeIn, normCode, slug, codeFromSlug, reviewCourse, hasCheck, COLORS, COURSES, labIn, lectureIn } from '../public/courses.js';
import { buildWeek, buildSuggestions } from '../scripts/plan.mjs';
import { lecturesEnded, studyLog, lecId } from '../public/render.js';
import { validCard } from '../scripts/deck.mjs';
import { winterCalendar, at } from './fixtures/winter-week.mjs';

const winter = JSON.parse(readFileSync(new URL('../config/winter2027.json', import.meta.url), 'utf8'));
const plan = (now, extra = {}) => buildWeek({ now: at(...now), calItems: winterCalendar().filter((i) => i.end >= at(...now) - 12 * 3600e3), tasks: [], grades: { courses: [], winter: winter.courses, winterUnits: winter.units }, ...extra });
const items = (w, re) => w.days.flatMap((d) => d.items.filter((i) => re.test(i.title)).map((i) => ({ ...i, day: d.key })));

test('every winter course on Bear Tracks is known and has its own colour', () => {
  for (const c of winter.courses) { assert.equal(codeIn(`${c} LEC`), c); assert.match(COLORS[c] || '', /^#/); }
  const cols = winter.courses.map((c) => COLORS[c]); assert.equal(new Set(cols).size, cols.length);
});
test('course codes are read in any spacing or case, and fall courses still work', () => {
  assert.equal(codeIn('EN PH 131 LAB'), 'EN PH 131'); assert.equal(codeIn('ENPH131 quiz'), 'EN PH 131'); assert.equal(codeIn('en ph131'), 'EN PH 131');
  assert.equal(codeIn('MATH100 HW'), 'MATH 100'); assert.equal(codeIn('Floor Meeting'), ''); assert.equal(codeIn('MATH 1010'), '');
  assert.equal(normCode('EN PH 131'), 'EN PH 131'); assert.equal(normCode('BIOL 107'), 'BIOL 107'); assert.equal(normCode('NOT A CODE'), ''); assert.equal(normCode('OVERFLOW'), '');
});
test('ids carry no spaces and turn back into the course', () => {
  for (const { code } of COURSES) { assert.match(slug(code), /^[a-z]+\d{3}$/); assert.equal(codeFromSlug(slug(code)), code); }
  assert.equal(lecId('EN PH 131', '2027-01-04', '09:00'), 'at-enph131-2027-01-04-0900');
});
test('review titles give their course, two-word codes included', () => {
  assert.equal(reviewCourse('Review: EN PH 131 · Vectors'), 'EN PH 131'); assert.equal(reviewCourse('Review: MATH 101'), 'MATH 101'); assert.equal(reviewCourse('Dinner'), '');
});
test('deck cards for EN PH 131 are accepted', () => {
  assert.ok(validCard({ course: 'EN PH 131', set: 's', front: 'f', answer: 'a', wrong: ['b', 'c', 'd'], why: 'w' }));
});

test('each technical lecture of the first week gets its same-day recap; ENGL 199 and ENGG 160 get none', () => {
  const r = items(plan(['2027-01-04', '07:00']), /^Recap: /).filter((i) => i.day <= '2027-01-08');
  const n = (c) => r.filter((i) => i.title === `Recap: ${c} lecture`).length;
  assert.deepEqual(['EN PH 131', 'MATH 101', 'MATH 102', 'CHEM 105', 'ENGL 199', 'ENGG 160'].map(n), [3, 3, 3, 2, 0, 0]);
  assert.ok(!hasCheck('ENGL 199') && !hasCheck('ENGG 160') && hasCheck('CHEM 105'));
});
test('a written check replaces the EN PH 131 recap', () => {
  const w = plan(['2027-01-04', '07:00'], { checks: [{ id: 'lc-enph131-2027-01-04', code: 'EN PH 131', date: '2027-01-04', n: 3, practice: 0, done: false }] });
  const mon = w.days[0].items;
  assert.ok(mon.some((i) => i.title === 'Check: EN PH 131 lecture')); assert.ok(!mon.some((i) => i.title === 'Recap: EN PH 131 lecture'));
});
test('a missed winter lecture gets a catch-up block', () => {
  const w = plan(['2027-01-04', '11:00'], { attend: { 'at-enph131-2027-01-04-0900': { v: 'n' } } });
  assert.equal(items(w, /^Catch up: EN PH 131/).length, 1);
});
test('no lab prep for labs in the first week of term', () => {
  const w = plan(['2027-01-01', '09:00']);
  assert.equal(items(w, /lab prep|prelab/).filter((i) => i.day < '2027-01-08').length, 0);
  assert.equal(w.extras.filter((x) => x.until < at('2027-01-11', '00:00')).length, 0);
});
test('from the second week: MATH labs get two prep parts, EN PH 131 a prelab the day before', () => {
  const w = plan(['2027-01-06', '07:00']);
  assert.equal(items(w, /^MATH 101 lab prep/).filter((i) => i.id.includes('2027-01-11')).length, 2);
  assert.equal(items(w, /^MATH 102 lab prep/).filter((i) => i.id.includes('2027-01-15')).length, 2);
  assert.deepEqual(items(w, /^EN PH 131 prelab/).map((i) => [i.day, i.id])[0], ['2027-01-12', 'lp-enph131-2027-01-13-1']);
  assert.equal(items(w, /ENGG 160 (lab prep|prelab)/).length, 0);
});
test('lab and lecture titles are matched only at the start', () => {
  assert.equal(labIn('EN PH 131 LAB'), 'EN PH 131'); assert.equal(labIn('EN PH 131 LABEL'), ''); assert.equal(labIn('My EN PH 131 LAB'), ''); assert.equal(lectureIn('MATH 101 LEC'), 'MATH 101');
});
test('due items show their winter course', () => {
  const w = plan(['2027-01-06', '07:00'], { tasks: [{ id: 't', content: 'EN PH 131 — Homework 1', due: { date: '2027-01-14' } }] });
  assert.equal(items(w, /Homework 1/).find((i) => i.kind === 'task').course, 'EN PH 131');
});
test('winter courses get spaced reviews once they have taught topics, before any marks exist', () => {
  const topics = [{ course: 'EN PH 131', topic: 'Vectors', taught: 'Jan 4', last: null, error: '' }];
  const fall = { code: 'MATH 100', current: 80, components: [{ name: 'Final', weight: 50, pct: null }] };
  const exams = [{ code: 'MATH 100', date: '2026-12-09', start: '08:30', hours: 3 }];
  const w = plan(['2027-01-18', '07:00'], { topics, exams, grades: { courses: [fall], winter: winter.courses, winterUnits: winter.units } });
  const r = items(w, /^Review: /); assert.ok(r.length >= 1); assert.ok(r.every((i) => reviewCourse(i.title) === 'EN PH 131')); assert.equal(r[0].title, 'Review: EN PH 131 · Vectors');
  assert.equal(items(plan(['2027-01-04', '07:00'], { exams }), /^Review: /).length, 0);
});
test('a new course never gets a review block with no topic behind it', () => {
  const topics = [{ course: 'EN PH 131', topic: 'Vectors', taught: 'Jan 4', last: null, error: '' }, { course: 'CHEM 105', topic: 'Kinetics', taught: 'Jan 5', last: null, error: '' }];
  const r = items(plan(['2027-01-18', '07:00'], { topics }), /^Review: /);
  assert.deepEqual(r.map((i) => i.title).sort(), ['Review: CHEM 105 · Kinetics', 'Review: EN PH 131 · Vectors']);
});
test('suggestions about a fall course stop once its final is written', () => {
  const math = (date) => ({ code: 'MATH 100', final: { date }, components: [{ name: 'Final', weight: 50, pct: null }], needed: [], neededOn: 'Final' });
  const week = { days: [{ key: '2027-01-04', items: [] }] }, sources = {};
  const ids = (date) => buildSuggestions({ grades: { courses: [math(date)] }, patterns: { lateNight: 5 }, week, sources }).map((s) => s.id);
  assert.ok(!ids('2026-12-09').includes('spacing')); assert.ok(ids('2027-01-20').includes('spacing'));
  const late = buildSuggestions({ grades: { courses: [] }, patterns: { lateNight: 5 }, week, sources }).find((s) => s.id === 'sleep'); assert.doesNotMatch(late.action, /PHYS 130/);
});

test('roll call asks about all of Monday, EN PH 131 included', () => {
  const w = plan(['2027-01-04', '07:00']);
  const due = lecturesEnded({ data: { week: w } }, at('2027-01-04', '13:00').getTime());
  assert.deepEqual(due.map((l) => l.code), ['EN PH 131', 'MATH 101', 'MATH 102']);
});
test('a finished EN PH 131 check counts as study time for that course', () => {
  const id = 'lr-enph131-2027-01-04';
  assert.equal(studyLog({ controls: { doneAt: { [id]: at('2027-01-04', '15:00').getTime() } } })[0].c, 'EN PH 131');
});
