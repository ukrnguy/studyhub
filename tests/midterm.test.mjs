import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSession, daysTo, defaultTested, detect, gapsOf, listMidterms, markRun, midId, ownId, planSessions, runPhase, sessionInfo, summary, toPack, topicsFor } from '../public/midterm.js';
import { DAY, noon } from '../public/review.js';
import { addToBank, readLectures } from '../scripts/bank.mjs';
import { buildWeek, topicKey } from '../scripts/plan.mjs';
import { torqueState } from '../public/render.js';
import { midCard } from '../public/midterm-view.js';
import { isMC, scoreOf } from '../public/finals/core.js';
import { midtermData } from '../scripts/midterms.mjs';
import { comingUp } from '../public/neglect.js';
import { winterCalendar, at } from './fixtures/winter-week.mjs';

const NAMES = ['Integration by parts', 'Trig integrals', 'Partial fractions', 'Volumes by shells', 'Polar curves', 'Series convergence'];
const TYPES = ['practice', 'memorize', 'practice', 'complicated', 'practice', 'understand'];
const topics = NAMES.map((topic, n) => ({ course: 'MATH 101', topic, taught: `Jan ${11 + n}`, last: null, error: '' }));
const key = (n) => topicKey('MATH 101', NAMES[n]);
const line = (n, kind, text) => `2027-01-${11 + n} | MATH 101 | ${NAMES[n]} | ${kind} | ${text}`;
const lecture = (n) => [line(n, 'TYPE', TYPES[n]), ...[1, 2, 3].map((i) => line(n, 'QUESTION', `${NAMES[n]} ${i}? | a | b | c | d | B | because`)), line(n, 'PROVE', `${NAMES[n]} harder? | a | b | c | d | C | because`), line(n, 'METHOD', `${NAMES[n]} which? | a | b | c | d | A | because`), line(n, 'IDEA', '0 | Whole | All of it'), line(n, 'PRACTICE', `${NAMES[n]} problem | 4 | 1) set up 2) plug in 3) solve 4) check`)];
const pool = addToBank(null, readLectures(NAMES.flatMap((_, n) => lecture(n)), topics, { from: '2027-01-04', to: '2027-02-28' }), Date.parse('2027-01-20T18:00:00Z')).bank;
const mid = (date = '2027-02-11', x = {}) => ({ id: midId('MATH 101', date), code: 'MATH 101', date, start: '18:00', name: 'midterm', tested: NAMES.map((_, n) => key(n)), ...x });
const ctx = (now, x = {}) => ({ m: mid(), pool, quiz: {}, solved: {}, kinds: {}, now: noon(now), ...x });
const rec = (id, k, date, ok, s, w) => ({ [`${id}~${date}`]: { at: noon(date), ok, k, s, ...(w ? { w } : {}) } });
const qid = (n, i = 0) => Object.values(pool.qs).filter((q) => q.k === key(n) && !q.pv && !q.m)[i].id;
const pid = (n) => Object.keys(pool.papers).find((p) => pool.papers[p].k === key(n));

// ---------- which midterms there are ----------
const ev = (title, day, time = '18:00') => ({ title, allDay: false, start: at(day, time), end: at(day, '19:30') });
test('a midterm is read from the calendar or a to-do; study sessions and results for one are not midterms', () => {
  const got = detect({ calItems: [ev('MATH 101 Midterm', '2027-02-11'), ev('CHEM 105 midterm review session', '2027-02-10'), ev('Floor midterm party', '2027-02-10')], tasks: [{ content: 'EN PH 131 — Midterm 1', due: { date: '2027-02-12' } }, { content: 'Study for MATH 102 midterm', due: { date: '2027-02-12' } }, { content: 'CHEM 105 Midterm results posted', due: { date: '2027-02-20' } }] });
  assert.deepEqual(got.map((m) => [m.code, m.date, m.start]), [['MATH 101', '2027-02-11', '18:00'], ['EN PH 131', '2027-02-12', '']]);
  assert.equal(got[0].min, 90); assert.equal(got[0].id, 'mt-math101-2027-02-11');
});
test('the same midterm on the calendar and in the to-dos is one midterm, with the calendar time', () => {
  const got = detect({ calItems: [ev('MATH 101 Midterm', '2027-02-11')], tasks: [{ content: 'MATH 101 midterm', due: { date: '2027-02-11' } }] });
  assert.equal(got.length, 1); assert.equal(got[0].start, '18:00');
});
test('a date he entered beats one that was found within a few days, and a removed one stays away', () => {
  const auto = [{ id: 'mt-math101-2027-02-11', code: 'MATH 101', date: '2027-02-11', start: '18:00' }], own = { id: ownId('MATH 101', '2027-02-12'), code: 'MATH 101', date: '2027-02-12', start: '09:00' };
  assert.deepEqual(listMidterms(auto, { own: { [own.id]: own } }).map((m) => m.date), ['2027-02-12']);
  assert.deepEqual(listMidterms(auto, { off: { 'mt-math101-2027-02-11': true } }), []);
  assert.deepEqual(listMidterms(auto, { own: { x: null } }).length, 1);
});
test('days are counted in Edmonton time', () => { assert.equal(daysTo('2027-02-11', Date.parse('2027-02-11T05:30:00Z')), 1); assert.equal(daysTo('2027-02-11', Date.parse('2027-02-11T06:30:00Z')), 0); });

// ---------- tested topics ----------
test('tested topics are what was taught since the last midterm, and his own taps win', () => {
  const list = topicsFor(topics, pool, ['MATH 101'])['MATH 101'];
  assert.equal(list.length, 6); assert.equal(list[0].at, '2027-01-11');
  const m = { id: 'b', code: 'MATH 101', date: '2027-02-11' }, first = { id: 'a', code: 'MATH 101', date: '2027-01-13' };
  assert.equal(defaultTested(m, list, [m]).length, 6);
  assert.deepEqual(defaultTested(m, list, [m, first]), [key(2), key(3), key(4), key(5)]);
  assert.deepEqual(defaultTested(m, list, [m, first], { [key(0)]: true, [key(5)]: false }), [key(0), key(2), key(3), key(4)]);
  assert.equal(defaultTested({ ...m, date: '2027-01-14' }, list, []).length, 3);
});

// ---------- the 12 days ----------
const stages = (plan) => plan.map((s) => `${s.left}:${s.stage}`).join(' ');
const sched = (now, x = {}) => planSessions({ list: [mid()], now: noon(now), done: {}, ...x });
test('nothing is planned until 12 days before', () => assert.deepEqual(sched('2027-01-29'), []));
test('the 12 days: find the gaps, rehearse 5 or 6 days before, then fix what it found, and a light evening', () => {
  assert.equal(stages(sched('2027-01-30')), '12:find 6:reh 4:fix 2:fix 1:eve');
  assert.deepEqual(sched('2027-01-30').map((s) => s.min), [20, 40, 30, 30, 25]);
  assert.equal(stages(sched('2027-02-06')), '5:reh 4:fix 2:fix 1:eve');
});
test('no seven days hold more than four sessions for one midterm, also after a missed one', () => {
  for (const now of ['2027-01-30', '2027-02-03', '2027-02-04', '2027-02-05']) {
    const lefts = sched(now).map((s) => s.left);
    for (let d = 12; d >= 7; d--) assert.ok(lefts.filter((l) => l <= d && l > d - 7).length <= 4, `${now}: ${lefts}`);
  }
});
test('a finished session is not planned again and keeps its number', () => {
  const done = { 'ms-math101-2027-02-11-find': noon('2027-01-30'), 'ms-math101-2027-02-11-reh': noon('2027-02-05'), 'ms-math101-2027-02-11-fix1': noon('2027-02-07') };
  assert.deepEqual(sched('2027-02-08', { done }).map((s) => s.id.slice(22)), ['fix2', 'eve']);
});
test('a midterm entered late still gets what fits: the rehearsal first, then fixing, and nothing new the day before', () => {
  assert.equal(stages(sched('2027-02-05')), '6:reh 4:fix 2:fix 1:eve');
  assert.equal(stages(sched('2027-02-08')), '3:reh 2:fix 1:eve');
  assert.equal(stages(sched('2027-02-10')), '1:eve');
  assert.deepEqual(sched('2027-02-11'), []);
});
test('a second midterm two days later always gets at least one fix session', () => {
  for (const now of ['2027-02-01', '2027-02-02', '2027-02-03']) {
    const p = planSessions({ list: [mid(), mid('2027-02-13', { id: 'mt-chem105-2027-02-13', code: 'CHEM 105' })], now: noon(now), done: { 'ms-math101-2027-02-11-find': noon('2027-02-01') } });
    for (const code of ['MATH 101', 'CHEM 105']) assert.ok(p.some((s) => s.code === code && s.stage === 'fix'), `${now} ${code}`);
  }
});
test('two midterms close together share the fix sessions, and the one with more weight and gaps never gets fewer', () => {
  const two = (a, b) => planSessions({ list: [mid(), mid('2027-02-12', { id: 'mt-chem105-2027-02-12', code: 'CHEM 105' })], now: noon('2027-01-31'), done: {}, score: { 'mt-math101-2027-02-11': a, 'mt-chem105-2027-02-12': b } });
  const p = two(9, 3), n = (code, stage) => p.filter((s) => s.code === code && s.stage === stage).length;
  assert.ok(n('MATH 101', 'fix') >= n('CHEM 105', 'fix')); assert.ok(n('CHEM 105', 'fix') >= 1); assert.ok(p.filter((s) => s.stage === 'fix').length <= 4);
  for (const code of ['MATH 101', 'CHEM 105']) for (const s of ['find', 'reh', 'eve']) assert.equal(n(code, s), 1);
  const days = p.map((s) => s.days[0]); assert.equal(new Set(days).size, days.length);
});

// ---------- what is in a session ----------
test('finding the gaps covers every tested topic, timed, with the last tenth for checking', () => {
  const s = buildSession('find', ctx('2027-01-30'));
  assert.equal(new Set(s.set.map((x) => x.k)).size, 6); assert.equal(s.min, 20); assert.equal(s.check, 2); assert.deepEqual(s.steps, []); assert.ok(!s.thin);
  assert.ok(s.used <= 18.01);
});
test('only tested topics are used', () => {
  const s = buildSession('reh', ctx('2027-02-08', { m: mid('2027-02-11', { tested: [key(0), key(2)] }) }));
  assert.ok(s.set.length); assert.ok(s.set.every((x) => [key(0), key(2)].includes(x.k)));
});
test('fixing follows the reason: didn\'t get it is explained, a slip goes to the timed part', () => {
  const quiz = { ...rec(qid(0), key(0), '2027-01-30', false, 'q', 'idea'), ...rec(pid(2), key(2), '2027-01-30', false, 'solve', 'slip') };
  const s = buildSession('fix', ctx('2027-02-03', { quiz }));
  assert.equal(s.steps[0].t, 'idea'); assert.ok(s.steps.every((x) => x.k === key(0))); assert.ok(s.steps.some((x) => x.mode === 'ex'));
  assert.ok(s.set.some((x) => x.k === key(2) && x.t === 'paper')); assert.equal(s.min, 30);
  const used = new Set(s.steps.map((x) => String(x.id || '').split('~')[0])); assert.ok(s.set.every((x) => !used.has(x.id.split('~')[0])));
});
test('the rehearsal is mostly paper problems', () => {
  const s = buildSession('reh', ctx('2027-02-08')); assert.equal(s.min, 40); assert.equal(s.check, 4);
  assert.ok(s.set.filter((x) => x.t === 'paper').length >= 3);
});
test('the day before holds only things he has already seen, and at most two solved problems', () => {
  assert.equal(buildSession('eve', ctx('2027-02-10')).steps.length, 0);
  const quiz = { ...rec(qid(1), key(1), '2027-02-01', true, 'q'), ...rec(pid(0), key(0), '2027-02-02', true, 'solve'), ...rec(pid(2), key(2), '2027-02-03', true, 'solve'), ...rec(pid(4), key(4), '2027-02-04', true, 'solve'), ...rec(pid(3), key(3), '2027-02-04', false, 'solve', 'method') };
  const s = buildSession('eve', ctx('2027-02-10', { quiz })), ids = s.steps.map((x) => x.id.split('~')[0]);
  assert.equal(s.steps.filter((x) => x.t === 'paper').length, 2); assert.ok(!ids.includes(pid(3))); assert.ok(ids.includes(qid(1))); assert.deepEqual(s.set, []);
});
test('with few stored questions the clock shrinks and the session says so', () => {
  const s = buildSession('reh', ctx('2027-02-08', { m: mid('2027-02-11', { tested: [key(1)] }) }));
  assert.ok(s.thin); assert.ok(s.min < 20);
  const none = buildSession('reh', ctx('2027-02-08', { pool: { topics: {}, qs: {}, papers: {}, ideas: {} } })); assert.deepEqual(none.set, []); assert.ok(none.thin); assert.equal(none.min, 40);
});
test('a gap is an unfixed miss; a right answer on a later day closes it', () => {
  const quiz = rec(qid(0), key(0), '2027-01-30', false, 'q', 'idea');
  const g = gapsOf(ctx('2027-02-03', { quiz })); assert.deepEqual(g.gaps.map((x) => x.k), [key(0)]); assert.equal(g.fresh.length, 5);
  const g2 = gapsOf(ctx('2027-02-04', { quiz: { ...quiz, ...rec(qid(0, 1), key(0), '2027-02-03', true, 'q') } })); assert.equal(g2.gaps.length, 0); assert.equal(g2.solid.length, 1);
});

// ---------- the timed run, on the Finals engine ----------
test('a set becomes a Finals pack: choices with a key, paper problems with a line per step', () => {
  const s = buildSession('reh', ctx('2027-02-08')), p = toPack(s, { id: 'x', course: 'MATH 101' });
  for (const q of p.questions) { const x = s.set[q.n - 1]; assert.equal(isMC(q), x.t === 'q'); if (x.t === 'paper') { assert.equal(q.scheme.length, 4); assert.equal(q.scheme[0].t, 'set up'); } }
  assert.equal(p.total, p.questions.reduce((n, q) => n + q.marks, 0));
});
test('the last tenth of a run is for checking, and time runs out by itself', () => {
  const run = { start: 1000, min: 40, check: 4 };
  assert.equal(runPhase(run, 1000).p, 'work'); assert.equal(runPhase(run, 1000 + 36 * 60e3).p, 'check'); assert.equal(runPhase({ ...run, chk: { at: 2000 } }, 3000).p, 'check');
  const over = runPhase(run, 1000 + 90 * 60e3); assert.equal(over.p, 'mark'); assert.equal(over.stop, 1000 + 40 * 60e3);
  assert.equal(runPhase({ ...run, stop: 5000 }, 9000).stop, 5000);
});
test('marking gives one answer per question, with its reason, and counts what checking saved', () => {
  const s = buildSession('find', ctx('2027-01-30')), p = toPack(s, { id: 'x', course: 'MATH 101' }), mc = p.questions.filter(isMC), right = (q) => 'abcd'.indexOf(q.key);
  const picks = Object.fromEntries(mc.map((q) => [q.id, right(q)])); picks[mc[0].id] = (right(mc[0]) + 1) % 4; delete picks[mc[1].id];
  const run = { start: 1, picks, chk: { at: 5, picks: { ...picks, [mc[2].id]: (right(mc[2]) + 1) % 4 } } };
  const r = markRun(p, s, run, { ticks: {}, why: { [mc[0].id]: 'slip' } }, 99);
  assert.equal(r.saved, 1); assert.equal(r.res[mc[0].id].ok, false); assert.equal(r.res[mc[0].id].w, 'slip'); assert.equal(r.res[mc[1].id].ok, false); assert.equal(r.res[mc[2].id].ok, true); assert.equal(r.res[mc[2].id].w, undefined);
  assert.equal(r.why.slip, 1); assert.ok(r.res[mc[0].id].k); assert.equal(r.total, p.total);
});
test('part of a paper problem scores its lines but the topic still counts as missed', () => {
  const s = buildSession('reh', ctx('2027-02-08')), p = toPack(s, { id: 'x', course: 'MATH 101' }), q = p.questions.find((x) => !isMC(x));
  const r = markRun(p, s, { start: 1, picks: {} }, { ticks: { [q.id]: [true, true, false, true] }, why: { [q.id]: 'forgot' } }, 9);
  assert.equal(r.score, 3); assert.equal(r.res[q.id].ok, false); assert.equal(r.res[q.id].s, 'solve'); assert.equal(scoreOf(q, [true, true, false, true]), 3);
});
test('session ids turn back into their midterm and stage', () => {
  assert.deepEqual(sessionInfo('ms-enph131-2027-02-11-fix2'), { mid: 'mt-enph131-2027-02-11', stage: 'fix', n: 2, code: 'EN PH 131', date: '2027-02-11' }); assert.equal(sessionInfo('dr-2027-01-01'), null);
});

// ---------- in the week plan ----------
const plan = (day, x = {}) => buildWeek({ now: at(day, '07:00'), calItems: winterCalendar().filter((i) => i.end >= at(day, '07:00') - 12 * 3600e3), tasks: [], grades: { courses: [] }, ...x });
const ms = (w) => w.days.flatMap((d) => d.items.filter((i) => /^ms-/.test(i.id || '')).map((i) => ({ ...i, day: d.key })));
test('the plan holds the sessions, in free time, and the midterm itself', () => {
  const w = plan('2027-01-30', { midterms: { list: [mid('2027-02-10')], done: {} } }), got = ms(w);
  assert.ok(got.length >= 5); assert.equal(got[0].title, 'MATH 101: find the gaps'); assert.ok(got.every((i) => i.check && i.end > i.at)); assert.equal(new Set(got.map((i) => i.day)).size, got.length);
  const ex = w.days.find((d) => d.key === '2027-02-10').items.find((i) => i.kind === 'exam'); assert.equal(ex.title, 'MATH 101 midterm'); assert.ok(!got.some((i) => i.day >= '2027-02-10'));
});
test('without a midterm the plan is exactly what it was', () => {
  const extra = { topics: [{ course: 'MATH 101', topic: 'Volumes', taught: 'Jan 11', last: null, error: '' }], grades: { courses: [], winter: ['MATH 101'] } };
  assert.deepEqual(plan('2027-01-18', { ...extra, midterms: { list: [], done: {} } }), plan('2027-01-18', extra));
  assert.deepEqual(plan('2027-01-18', { ...extra, midterms: { list: [mid('2027-03-11')], done: {} } }), plan('2027-01-18', extra));
});
test('during a midterm run-up the longer review blocks step aside, short daily reviews stay', () => {
  const extra = { topics: [{ course: 'CHEM 105', topic: 'Kinetics', taught: 'Jan 11', last: null, error: '' }], grades: { courses: [], winter: ['CHEM 105'] } };
  const n = (w) => w.days.flatMap((d) => d.items).filter((i) => i.kind === 'review').length;
  assert.ok(n(plan('2027-02-01', extra)) > 0); assert.equal(n(plan('2027-02-01', { ...extra, midterms: { list: [mid()], done: {} } })), 0);
});
test('a session day is not mistaken for an exam day by Torque', () => {
  const w = plan('2027-01-30', { midterms: { list: [mid()], done: {} } });
  assert.equal(torqueState({ data: { week: w }, controls: {} }, at('2027-01-30', '09:00').getTime()).exam, false);
});
test('the summary names the next session and what is open', () => {
  const w = plan('2027-01-31', { midterms: { list: [mid()], done: { 'ms-math101-2027-02-11-find': noon('2027-01-30') } } });
  const s = summary({ m: mid(), days: w.days, done: { 'ms-math101-2027-02-11-find': 1 }, ctx: ctx('2027-01-31', { quiz: rec(qid(0), key(0), '2027-01-30', false, 'q', 'idea') }) });
  assert.equal(s.left, 11); assert.deepEqual(s.stages.map((x) => x.state), ['done', 'now', 'todo', 'todo']); assert.equal(s.next.id, 'ms-math101-2027-02-11-reh'); assert.equal(s.gaps, 1); assert.equal(s.of, 6);
});

// ---------- in the sync ----------
const sync = (day, x = {}) => midtermData({ calItems: [ev('MATH 101 Midterm', '2027-02-11')], tasks: [], controls: {}, topics, bank: pool, kinds: {}, solved: {}, grades: { courses: [] }, prev: {}, now: noon(day), codes: ['MATH 101', 'CHEM 105'], ...x });
test('the sync publishes the topics always, and the questions only when a midterm is near', () => {
  const far = sync('2027-01-20'), near = sync('2027-01-30');
  assert.equal(far.doc.topics['MATH 101'].length, 6); assert.deepEqual(far.doc.topics['CHEM 105'], []); assert.deepEqual(far.doc.pool.qs, {}); assert.equal(far.doc.auto.length, 1);
  assert.ok(Object.keys(near.doc.pool.qs).length >= 24); assert.ok(Object.values(near.doc.pool.papers).length >= 6); assert.equal(near.plan.list[0].tested.length, 6);
});
test('one alert when the run-up starts, never a second one', () => {
  assert.deepEqual(sync('2027-01-29').alerts, []);
  const a = sync('2027-01-30'); assert.equal(a.alerts.length, 1); assert.match(a.alerts[0].title, /MATH 101 midterm in 12 days/);
  assert.deepEqual(sync('2027-01-31', { prev: a.state }).alerts, []);
});
test('a midterm that was written is remembered after its calendar entry is gone; one that was called off is not', () => {
  const st = sync('2027-02-05').state;
  assert.equal(sync('2027-02-13', { prev: st, calItems: [] }).doc.auto.length, 1);
  assert.equal(sync('2027-02-06', { prev: st, calItems: [] }).doc.auto.length, 0);
  assert.equal(sync('2027-04-13', { prev: st, calItems: [] }).doc.auto.length, 0);
});
test('a midterm entered in the app counts, gaps raise its share, and the neglect warning knows it', () => {
  const own = { id: 'mt-chem105-2027-02-10', code: 'CHEM 105', date: '2027-02-10', start: '18:00' };
  const quiz = rec(qid(0), key(0), '2027-01-29', false, 'q', 'idea'), d = sync('2027-01-31', { controls: { mt: { own: { [own.id]: own } }, quiz } });
  assert.equal(d.plan.list.length, 2); assert.ok(d.plan.score['mt-math101-2027-02-11'] > d.plan.score[own.id]);
  assert.deepEqual(comingUp({ now: noon('2027-01-31'), midterms: d.plan.list })['CHEM 105'], { name: 'midterm', date: '2027-02-10', test: true });
});

test('the card on Today names the day of the next session, not a clock time', () => {
  const now = Date.parse('2027-01-20T18:00:00Z'), m = { id: 'mt-math101-2027-01-28', code: 'MATH 101', date: '2027-01-28' };
  const week = { days: [{ key: '2027-01-22', items: [{ kind: 'block', id: 'ms-math101-2027-01-28-find', sort: Date.parse('2027-01-22T21:00:00Z'), title: 'MATH 101: find the gaps' }] }] };
  const html = midCard({ controls: {}, data: { week, midterm: { json: JSON.stringify({ auto: [m] }) } } }, now);
  assert.match(html, /Next: find the gaps, Friday\./i);
  assert.doesNotMatch(html, /\d\d:\d\d/);
});
