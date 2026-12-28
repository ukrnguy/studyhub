import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { keepSnapshots, comingUp, watchOf, neglected as find, freeSlot, withAdded } from '../public/neglect.js';
import { studyLog, torqueNeglect, torqueSuggest } from '../public/render.js';
import { buildWeek } from '../scripts/plan.mjs';
import { dayAhead, dayFit } from '../public/day.js';
import { winterCalendar, at } from './fixtures/winter-week.mjs';

const H = 3600e3, DAY = 24 * H, NOW = at('2027-01-20', '12:00').getTime();   // a Wednesday
const ahead = { 'CHEM 105': { name: 'midterm', date: '2027-02-03', test: true } };
const items = [{ id: 't1', c: 'CHEM 105', m: 90 }, { id: 'rv-chem-105-kinetics', c: 'CHEM 105', m: 30 }, { id: 't2', c: 'MATH 101', m: 120 }];
const state = (over = {}) => ({ gotControls: true, controls: { focusLog: [], ...over.controls }, data: { week: { updatedAt: new Date(NOW - H).toISOString(), days: [], todos: [{ id: 't1' }, { id: 't2' }], watch: { from: '2027-01-13', items, ahead, ...over.watch }, ...over.week }, sessions: { items: over.sessions || [] } } });
const neglected = (s, now) => find(s, studyLog(s), now);
const run = (c, m, d = 2, extra = {}) => ({ s: NOW - d * DAY, m, c, ...extra });

test('a course under half its planned week with a midterm ahead is named, with its minutes and the date', () => {
  const n = neglected(state({ controls: { focusLog: [run('CHEM 105', 40), run('MATH 101', 180)] } }), NOW);
  assert.equal(n.code, 'CHEM 105'); assert.equal(n.min, 40); assert.equal(n.days, 8);
  assert.equal(n.text, '40 min on CHEM 105 in 8 days. MATH 101 got 3 h. The midterm is in 2 weeks. At this pace you walk in with 1 h 10 min more.');
});
test('no time at all reads as such, and homework is named with its day', () => {
  const n = neglected(state({ watch: { ahead: { 'CHEM 105': { name: 'Homework 2', date: '2027-01-22', test: false } } } }), NOW);
  assert.equal(n.text, 'Nothing on CHEM 105 in 8 days. Your plan had 2 h. Homework 2 is due in 2 days.');
});
test('no time and a test ahead: he says what that leads to', () => {
  assert.match(neglected(state(), NOW).text, /The midterm is in 2 weeks\. At this pace you walk in with nothing more\.$/);
});
test('every winter course can trigger it, ENGL and ENGG included', () => {
  for (const code of ['EN PH 131', 'MATH 101', 'MATH 102', 'CHEM 105', 'ENGL 199', 'ENGG 160']) {
    const days = [13, 14, 15, 16, 17, 18, 19].map((n) => ({ key: `2027-01-${n}`, items: n === 14 ? [{ kind: 'block', id: 'w1', title: `${code} Assignment 1`, at: 1, end: 1 + 90 * 60e3 }] : [] }));
    for (const content of [`${code} Midterm`, `${code} Assignment 1`]) {
      const tasks = [{ id: 'w1', content, due: { date: '2027-01-26' } }], watch = watchOf(keepSnapshots({}, days), comingUp({ now: NOW, tasks }), NOW);
      const s = state({ watch, week: { todos: [{ id: 'w1' }] } }), n = neglected(s, NOW);
      assert.equal(n && n.code, code, content); assert.ok(n.text.includes(code));
    }
  }
});
test('another course is only held up against it when it got at least twice the time', () => {
  const n = neglected(state({ controls: { focusLog: [run('CHEM 105', 40), run('MATH 101', 60)] } }), NOW);
  assert.match(n.text, /in 8 days\. Your plan had 2 h\./);
});
test('names from Todoist cannot put markup in his card, and the button names the slot', () => {
  const w = plan(), t = torqueNeglect(state({ week: { days: w.days }, watch: { ahead: { 'CHEM 105': { name: '<img src=x>', date: '2027-01-22' } } }, controls: { dayMode: 'clock' } }), NOW);
  assert.match(torqueNeglect(state({ week: { days: w.days } }), NOW).act, /Add 45 min (today|tomorrow)</);   // the day in order names no hour
  assert.ok(!t.act.includes('<img')); assert.ok(!/words\.innerHTML|p\.innerHTML/.test(readFileSync(new URL('../public/torque-close.js', import.meta.url), 'utf8')), 'the close-up sets words as text'); assert.match(t.act, /Book 45 min (today|tomorrow) at \d\d:\d\d/);
});
test('a quiet course never triggers it', () => {
  assert.equal(neglected(state({ watch: { ahead: {} } }), NOW), null);
  assert.equal(neglected(state({ watch: { ahead: { 'CHEM 105': { ...ahead['CHEM 105'], date: '2027-01-20' } } } }), NOW), null, 'the test is today');
});
test('it goes away once the time is put in, whichever way it was', () => {
  const none = (o) => assert.equal(neglected(state(o), NOW), null);
  none({ controls: { focusLog: [run('CHEM 105', 60)] } });
  none({ sessions: [{ at: NOW - DAY, course: 'CHEM 105', min: 70 }] });
  none({ week: { todos: [{ id: 't2' }] } });                                      // the to-do was closed, no timer used
  none({ controls: { doneAt: { t1: NOW - H } } });
  assert.ok(neglected(state({ controls: { focusLog: [run('CHEM 105', 200, 9)] } }), NOW), 'older time does not count');
});
test('timed work that was also ticked off is counted once', () => {
  const n = neglected(state({ controls: { focusLog: [run('CHEM 105', 20, 2, { i: 'rv-chem-105-kinetics' })], doneAt: { 'rv-chem-105-kinetics': NOW - 2 * DAY } } }), NOW);
  assert.equal(n.min, 30);
});
test('a small plan is no excuse when a test is close, but is one for ordinary homework', () => {
  const small = [{ id: 't1', c: 'CHEM 105', m: 20 }];
  assert.ok(neglected(state({ watch: { items: small } }), NOW));
  assert.equal(neglected(state({ watch: { items: small, ahead: { 'CHEM 105': { name: 'Homework 2', date: '2027-01-22' } } } }), NOW), null);
});
test('once a week per course, and one course a day', () => {
  const said = (code, d) => state({ controls: { neglect: { [code]: { at: NOW - d * DAY } } } });
  assert.equal(neglected(said('CHEM 105', 6), NOW), null); assert.ok(neglected(said('CHEM 105', 7.1), NOW));
  assert.equal(neglected(said('MATH 101', 0.1), NOW), null); assert.ok(neglected(said('MATH 101', 2), NOW));
});
test('the nearest test comes first', () => {
  const n = neglected(state({ watch: { ahead: { ...ahead, 'MATH 101': { name: 'midterm', date: '2027-01-26', test: true } } } }), NOW);
  assert.equal(n.code, 'MATH 101');
});
test('nothing is said without controls, on an exam day, or with no plan a week old', () => {
  assert.equal(torqueNeglect({ ...state(), gotControls: false }, NOW), null);
  assert.equal(torqueNeglect(state({ week: { finals: [{ daysLeft: 0 }] } }), NOW), null);
  assert.equal(neglected(state({ week: { watch: null } }), NOW), null);
  const t = torqueNeglect(state(), NOW); assert.match(t.act, /data-tqn="add" data-course="CHEM 105"/); assert.equal(t.emote, 'worried');
});
test('a tap on him the same day offers the block again, until one was added', () => {
  const s = state({ controls: { neglect: { 'CHEM 105': { at: NOW - H } } } });
  assert.match(torqueSuggest(s, NOW).act, /data-tqn="add"/);
  s.controls.neglect['CHEM 105'].add = { id: 'x' }; assert.doesNotMatch(torqueSuggest(s, NOW).act, /data-tqn/);
});

test('the plan is remembered once a day, for the week ahead, by course', () => {
  const d = (key, its) => ({ key, items: its }), blk = (id, title, min) => ({ kind: 'block', id, title, at: 1, end: 1 + min * 60e3 });
  const days = [d('2027-01-13', [blk('t1~5', 'CHEM 105 Homework (part 1 of 2)', 45), { kind: 'event', title: 'CHEM 105 LEC', at: 1, end: 9e6 }]), d('2027-01-14', [blk('t1~9', 'CHEM 105 Homework (part 2 of 2)', 45), blk('x', 'Laundry', 30)]), ...[15, 16, 17, 18, 19].map((n) => d(`2027-01-${n}`, [])), d('2027-01-20', [blk('late', 'MATH 101 HW', 60)])];
  const one = keepSnapshots({}, days); assert.deepEqual(one, { '2027-01-13': [{ id: 't1', c: 'CHEM 105', m: 90 }] });
  assert.deepEqual(keepSnapshots(one, [d('2027-01-13', [])]), one, 'the first plan of the day stays');
  let s = {}; for (let n = 10; n < 30; n++) s = keepSnapshots(s, [d(`2027-01-${n}`, [])]); assert.equal(Object.keys(s).length, 10);
  assert.ok(!Object.values(one).flat().some(Array.isArray), 'Firestore refuses arrays inside arrays');
});
test('the watch compares with the plan of a week ago, and starts only a week into term', () => {
  const snaps = { '2027-01-12': [], '2027-01-13': items, '2027-01-14': [] };
  assert.equal(watchOf(snaps, ahead, NOW).from, '2027-01-13');
  assert.equal(watchOf({ '2027-01-10': items }, ahead, NOW), null, 'too old');
  assert.equal(watchOf({ '2027-01-01': items }, ahead, at('2027-01-08', '12:00').getTime()), null, 'before the term');
});
test('what is coming up: tests three weeks out from the to-dos or the calendar, work ten days out', () => {
  const t = (content, date) => ({ id: content, content, due: { date } });
  const up = comingUp({ now: NOW, tasks: [t('CHEM 105 Midterm', '2027-02-03'), t('CHEM 105: Homework 2', '2027-01-22'), t('MATH 101 — Final project report', '2027-01-25'), t('ENGL 199 Essay', '2027-02-08'), t('MATH 102 survey', '2027-01-22')], calItems: [{ title: 'EN PH 131 MIDTERM EXAM', start: at('2027-02-05', '18:00') }, { title: 'CHEM 105 LEC', start: at('2027-01-21', '09:30') }], exams: [{ code: 'MATH 100', date: '2026-12-09' }] });
  assert.deepEqual(up, { 'CHEM 105': { name: 'midterm', date: '2027-02-03', test: true }, 'MATH 101': { name: 'Final project report', date: '2027-01-25', test: false }, 'EN PH 131': { name: 'midterm', date: '2027-02-05', test: true } });
});

const plan = (extra = {}, now = NOW) => buildWeek({ now: new Date(now), calItems: winterCalendar(4).filter((i) => i.end >= now - 12 * H), tasks: [], grades: { courses: [], winter: [] }, ...extra });
const clash = (days, s) => days.flatMap((d) => d.items).filter((i) => i.id !== s.id && i.at && i.at < s.end && (i.end || 0) > s.at && i.kind !== 'task');
test('a free slot is 45 minutes clear of classes, meals and blocks, never late', () => {
  const w = plan(), s = freeSlot(w.days, NOW);
  assert.equal(s.end - s.at, 45 * 60e3); assert.ok(s.at > NOW); assert.deepEqual(clash(w.days, s), []);
  const evening = at('2027-01-20', '20:50').getTime(); assert.ok(freeSlot(plan({}, evening).days, evening).at > at('2027-01-21', '08:00').getTime());
  assert.equal(freeSlot([0, 1, 2, 3, 4].map((n) => ({ key: `2027-01-${20 + n}`, items: [{ kind: 'event', title: 'Trip', at: NOW - DAY, end: NOW + 9 * DAY }] })), NOW), null);
});
test('an added block shows in the plan at once, once, and not after the planner has taken it over', () => {
  const add = { id: 'nb-chem105-2027-01-20', at: NOW + 3 * H, end: NOW + 3 * H + 45 * 60e3, made: NOW };
  const w = { ...plan(), updatedAt: new Date(NOW - H).toISOString() }, c = { neglect: { 'CHEM 105': { at: NOW, add } } };
  const has = (x) => x.days.flatMap((d) => d.items).filter((i) => i.id === add.id);
  const one = withAdded(w, c); assert.equal(has(one).length, 1); assert.equal(has(one)[0].title, 'CHEM 105 study block'); assert.equal(has(withAdded(one, c)).length, 1); assert.equal(has(w).length, 0);
  assert.equal(has(withAdded({ ...w, updatedAt: new Date(NOW + H).toISOString() }, c)).length, 0);
});
test('a class or exam counts for its whole length: on Today while it runs, and never as free time', () => {
  const w = plan({ exams: [{ code: 'CHEM 105', date: '2027-01-21', start: '13:00', hours: 3, place: '' }] }, at('2027-01-20', '07:00').getTime()), none = () => false;
  assert.equal(dayAhead(w.days[0].items, at('2027-01-20', '14:30').getTime(), none).event.title, 'EN PH 131 LAB');
  const wed = dayFit(w.days[0], at('2027-01-20', '07:00').getTime(), none, true); assert.ok(wed.free < 840 - 50 * 4 - 170, `${wed.free} min free`);
  const thu = dayFit(w.days[1], NOW, none, false); assert.ok(!thu.segs.some((s) => s.gap && s.start < at('2027-01-21', '16:00') && s.end > at('2027-01-21', '13:00')));
});
test('the planner keeps the added block at its time, plans around it, moves a missed one and then lets it go', () => {
  const s = freeSlot(plan().days, NOW), neglect = { 'CHEM 105': { at: NOW, add: { ...s, id: 'nb-chem105-2027-01-20', made: NOW } } };
  const find = (w) => w.days.flatMap((d) => d.items).filter((i) => i.id === 'nb-chem105-2027-01-20');
  const w = plan({ neglect, tasks: [{ id: 't', content: 'MATH 101 Homework', due: { date: '2027-01-22' } }] });
  assert.equal(find(w).length, 1); assert.equal(find(w)[0].at, s.at); assert.deepEqual(clash(w.days, { ...s, id: 'nb-chem105-2027-01-20' }), []);
  assert.equal(find(plan({ neglect, doneIds: ['nb-chem105-2027-01-20'] })).length, 0);
  const next = plan({ neglect }, s.end + 14 * H); assert.equal(find(next).length, 1); assert.ok(find(next)[0].at > s.end + 14 * H);
  assert.equal(find(plan({ neglect }, s.end + 4 * DAY)).length, 0);
});
