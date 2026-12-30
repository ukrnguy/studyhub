import test from 'node:test';
import assert from 'node:assert/strict';
import { BUDGET, DAY, dailySteps, dueTopics, fitDaily, fitDay, guessKinds, historyBy, lectureSteps, nextStep, noon, parseKinds, provenOf, setupOf } from '../public/review.js';
import { addToBank, publishFor, readLectures } from '../scripts/bank.mjs';
import { buildWeek, topicKey } from '../scripts/plan.mjs';
import { earnings } from '../public/rewards.js';
import { studyLog } from '../public/render.js';
import { winterCalendar, at } from './fixtures/winter-week.mjs';

const T0 = noon('2027-01-11'), day = (n) => T0 + n * DAY;
const topics = [{ course: 'MATH 102', topic: 'Row reduction' }, { course: 'MATH 102', topic: 'Linear independence' }, { course: 'CHEM 105', topic: 'Rate laws' }];
const q = (date, code, topic, text, kind = 'QUESTION') => `${date} | ${code} | ${topic} | ${kind} | ${text} | a | b | c | d | B | because`;
const lec = (date, code, topic, type, extra = []) => [`${date} | ${code} | ${topic} | TYPE | ${type}`, ...[1, 2, 3].map((n) => q(date, code, topic, `${topic} ${n}?`)), `${date} | ${code} | ${topic} | IDEA | 1 | Title | Body`, `${date} | ${code} | ${topic} | IDEA | 0 | Whole | All of it`, `${date} | ${code} | ${topic} | PRACTICE | Problem | 4 | 1) set up 2) plug in 3) solve 4) check`, ...extra];
const read = (lines) => readLectures(lines, topics, { from: '2027-01-04', to: '2027-02-28' });
test('a ticked review is not a right answer; a session finished without help still is', () => {
  const k = 'rv-math-101-shells', t = Date.parse('2027-01-20T18:00:00Z'), tick = { reviewed: { [k]: t }, revLog: { [k]: [t] }, doneAt: { [k]: t } };
  assert.deepEqual(provenOf(tick), {}); assert.deepEqual(provenOf({ ...tick, revOk: { [k]: [t + 5] } }), { [k]: [t + 5] }); assert.deepEqual(provenOf(null), {});
  const miss = { at: t - 2 * DAY, ok: false, k, s: 'q', w: 'idea' };
  assert.ok(nextStep(historyBy({ a: miss }, provenOf(tick))[k], ['prac'], 0, t).miss);
});
const plan = (now, extra) => buildWeek({ now: at(...now), calItems: winterCalendar().filter((i) => i.end >= at(...now) - 12 * 3600e3), tasks: [], grades: { courses: [] }, ...extra });

test('types are read from the label, two at most, and guessed only without one', () => {
  assert.deepEqual(parseKinds('memorize+practice'), ['mem', 'prac']); assert.deepEqual(parseKinds('Complicated'), ['cx']); assert.deepEqual(parseKinds('none'), []);
  assert.equal(guessKinds('Buffers and titrations')[0], 'cx'); assert.equal(guessKinds('Linear independence')[0], 'und'); assert.equal(guessKinds('Integration by parts')[0], 'prac');
});
test('lecture lines are read with and without the word QUESTION, and a bad answer letter is refused', () => {
  const plain = '2027-01-11 | CHEM 105 | Rate laws | What? | a | b | c | d | C | why, really';
  const [a] = read([plain]); assert.equal(a.qs[0].c, 2); assert.equal(a.qs[0].e, 'why, really');
  const [b] = read([q('2027-01-11', 'CHEM 105', 'Rate laws', 'What?')]); assert.equal(b.qs[0].q, 'What?'); assert.deepEqual(b.qs[0].o, ['a', 'b', 'c', 'd']);
  assert.equal(read([plain.replace('| C |', '| |')])[0].qs.length, 0);
});
test('a lecture with nothing to review is marked, and what it builds on is matched to his topics', () => {
  assert.equal(read(['2027-01-11 | MATH 102 | Row reduction | TYPE | none'])[0].skip, true);
  assert.equal(read(['2027-01-11 | MATH 102 | Row reduction | TYPE | practice | more'])[0].skip, true);
  assert.deepEqual(read(['2027-01-11 | MATH 102 | Linear independence | TYPE | understand | new | Row reduction'])[0].needs, [topicKey('MATH 102', 'Row reduction')]);
});
test('METHOD and PROVE questions stay out of the lecture check', () => {
  const [L] = read(lec('2027-01-11', 'MATH 102', 'Row reduction', 'practice', [q('2027-01-11', 'MATH 102', 'Row reduction', 'Which?', 'METHOD'), q('2027-01-11', 'MATH 102', 'Row reduction', 'Harder?', 'PROVE')]));
  assert.equal(L.qs.length, 3); assert.deepEqual(L.extra.map((x) => !!x.m), [true, false]);
});

test('each type has its own screens on the lecture day', () => {
  const rv = { practice: [{ id: 'p0', p: 'P', a: '1', s: '' }] }, qs = [1, 2, 3].map((n) => ({ id: 'q' + n, k: 'k', n }));
  const shape = (kind, paper = true) => lectureSteps({ qs, rv, kinds: [kind], paper }).map((s) => s.mode || s.t).join(' ');
  assert.equal(shape('mem'), 'q q q'); assert.equal(shape('und'), 'q q'); assert.equal(shape('prac'), 'q solve'); assert.equal(shape('cx'), 'ex q'); assert.equal(shape('prac', false), 'q');
});
test('a day of lecture reviews never passes 20 minutes, and homework removes the paper problem', () => {
  const c = (kinds, x = {}) => ({ kinds: [kinds], n: 3, practice: 1, ...x }), sum = (l) => l.reduce((t, x) => t + x.min, 0);
  const three = fitDay([c('prac'), c('prac'), c('prac')]); assert.ok(sum(three) <= BUDGET); assert.ok(three.some((x) => x.paper) && three.some((x) => x.cut));
  const hw = fitDay([c('prac', { covered: 'Homework 2' })])[0]; assert.equal(hw.paper, false); assert.equal(hw.cut, false); assert.equal(hw.min, 3);
});

const ok = (n, s = 'q') => ({ at: day(n), ok: true, k: 'k', s }), miss = (n, w, s = 'q') => ({ at: day(n), ok: false, k: 'k', s, ...(w ? { w } : {}) });
const dueIn = (st, n) => Math.round((st.due - day(n)) / DAY);
test('memorizing comes back after days, then a week, then three, and then it is finished', () => {
  assert.equal(dueIn(nextStep([ok(0)], ['mem'], T0, day(0)), 0), 3);
  assert.equal(dueIn(nextStep([ok(0), ok(3)], ['mem'], T0, day(3)), 3), 9);
  assert.equal(nextStep([ok(0), ok(3), ok(12), ok(38)], ['mem'], T0, day(38)), null);
});
test('a question does not count as solving a problem', () => {
  assert.equal(nextStep([ok(0)], ['prac'], T0, day(0)).clean, 0); assert.equal(nextStep([ok(0, 'solve')], ['prac'], T0, day(0)).clean, 1);
});
test('a complicated topic goes from solved example to setup to solving alone', () => {
  assert.equal(nextStep([], ['cx'], T0, day(0)).step, 'ex'); assert.equal(nextStep([ok(0, 'ex'), ok(0)], ['cx'], T0, day(1)).step, 'setup');
  assert.equal(nextStep([ok(0, 'ex'), ok(2, 'setup')], ['cx'], T0, day(3)).step, 'solve'); assert.equal(nextStep([ok(0, 'ex'), ok(4, 'solve'), ok(13, 'done')], ['cx'], T0, day(14)), null);
});
test('a topic with two types gets both: cards first, then the problem', () => {
  const st = nextStep([ok(0), ok(3), ok(12), ok(38)], ['mem', 'prac'], T0, day(39)); assert.equal(st.step, 'solve');
});
test('the reason for a miss picks the next step', () => {
  const step = (w, s) => { const st = nextStep([miss(0, w, s)], ['prac'], T0, day(0)); return [st.step, dueIn(st, 0)]; };
  assert.deepEqual(step('slip', 'solve'), ['solve', 2]); assert.deepEqual(step('forgot'), ['card', 1]); assert.deepEqual(step('idea'), ['explain', 1]); assert.deepEqual(step('method'), ['method', 2]); assert.deepEqual(step(), ['explain', 1]);
});
test('a miss is fixed on a later day, not by the next question the same day', () => {
  assert.equal(nextStep([miss(0, 'forgot'), { ...ok(0), at: day(0) + 60e3 }], ['und'], T0, day(0)).miss, true);
  assert.equal(nextStep([miss(0, 'forgot'), ok(1)], ['und'], T0, day(1)).miss, undefined);
  assert.equal(nextStep([miss(0, 'idea'), miss(1, 'idea')], ['und'], T0, day(1)).stuck, true);
});

const bankOf = (lines) => addToBank(null, read(lines), day(0)).bank;
const base = [...lec('2027-01-11', 'MATH 102', 'Row reduction', 'practice'), ...lec('2027-01-12', 'CHEM 105', 'Rate laws', 'memorize')];
test('old topics come back from the bank: a miss first, then what this week builds on', () => {
  const bank = bankOf([...base, ...lec('2027-01-18', 'MATH 102', 'Linear independence', 'understand | new | Row reduction')]);
  const [rr, , rl] = topics.map((t) => topicKey(t.course, t.topic)), id = Object.keys(bank.qs).find((x) => bank.qs[x].k === rl);
  const quiz = { [id]: { at: day(6), ok: false, k: rl, s: 'q', w: 'forgot' } };
  const due = dueTopics({ bank, quiz, now: day(7), current: [topicKey('MATH 102', 'Linear independence')] });
  assert.deepEqual(due.map((d) => [d.k, d.step, d.rank]), [[rl, 'card', 0], [rr, 'solve', 1]]); assert.equal(due[0].ids[0], id);
  assert.ok(fitDaily(due, 5).list.length === 1);
  const hub = publishFor(bank, due), steps = dailySteps(due, hub, '2027-01-18');
  assert.ok(steps.every((s) => s.id.includes('~2027-01-18'))); assert.equal(steps.at(-1).mode, 'solve');
});
test('nothing is due on the lecture day, or again on a day it was answered', () => {
  const bank = bankOf(base), k = topicKey('CHEM 105', 'Rate laws');
  assert.equal(dueTopics({ bank, now: day(0) }).length, 0);
  assert.ok(!dueTopics({ bank, now: day(9), quiz: { z: { at: day(9), ok: true, k, s: 'q' } } }).some((d) => d.k === k));
});
test('the bank keeps a label once given and reports when nothing changed', () => {
  const one = addToBank(null, read(base), day(0)); assert.equal(addToBank(one.bank, read(base), day(1)).changed, false);
  assert.equal(Object.keys(addToBank(one.bank, [], day(200)).bank.topics).length, 0);
});
test('which-method sets need three topics in a course', () => {
  const m = (d, t) => q(d, 'MATH 102', t, `Which for ${t}?`, 'METHOD'), two = [...lec('2027-01-11', 'MATH 102', 'Row reduction', 'practice', [m('2027-01-11', 'Row reduction')]), ...lec('2027-01-13', 'MATH 102', 'Linear independence', 'understand', [m('2027-01-13', 'Linear independence')])];
  const sets = (l) => dueTopics({ bank: bankOf(l), now: day(5) }).filter((d) => d.step === 'method').length;
  assert.equal(sets(two), 0); assert.equal(sets([...two, ...lec('2027-01-15', 'MATH 102', 'Determinants', 'practice', [m('2027-01-15', 'Determinants')])]), 1);
});
test('the setup is the first half of the numbered steps', () => assert.equal(setupOf('1) a 2) b 3) c 4) d'), '1) a\n2) b'));

const ck = (code, kinds, x = {}) => ({ id: `lc-${code.replace(/ /g, '').toLowerCase()}-2027-01-11`, code, date: '2027-01-11', n: 3, practice: 1, kinds, done: false, ...x });
const mon = (w) => w.days[0].items.filter((i) => i.recap);
test('Monday with three lectures stays within 20 minutes, older topics included', () => {
  const due = dueTopics({ bank: bankOf(lec('2027-01-05', 'CHEM 105', 'Rate laws', 'memorize')), now: at('2027-01-11', '07:00').getTime() }); assert.equal(due.length, 1);
  const sum = (kinds) => mon(plan(['2027-01-11', '07:00'], { checks: ['EN PH 131', 'MATH 101', 'MATH 102'].map((c) => ck(c, kinds)), review: { due } })).reduce((t, i) => t + i.min, 0);
  assert.ok(sum(['prac']) <= 20 && sum(['cx']) <= 20 && sum(['mem']) <= 20);
  const light = mon(plan(['2027-01-11', '07:00'], { checks: ['EN PH 131', 'MATH 101', 'MATH 102'].map((c) => ck(c, ['mem'])), review: { due } }));
  assert.equal(light.find((i) => i.id === 'dr-2027-01-11').title, 'Older topics');
});
test('homework due that week replaces the paper problem; lab work does not', () => {
  const w = (content) => mon(plan(['2027-01-11', '07:00'], { checks: [ck('MATH 101', ['prac'])], tasks: [{ id: 't', content, due: { date: '2027-01-15' } }] })).find((i) => /^Check/.test(i.title));
  assert.equal(w('MATH 101 — Homework 2').covered, 'Homework 2'); assert.equal(w('MATH 101 — Homework 2').paper, false); assert.equal(w('MATH 101 lab worksheet').paper, true);
});
test('a skipped lecture gets neither a check nor a recap', () => {
  assert.ok(!mon(plan(['2027-01-11', '07:00'], { review: { skip: ['lc-math101-2027-01-11'] } })).some((i) => /MATH 101/.test(i.title)));
});
test('older topics are not offered twice in a day', () => {
  const due = dueTopics({ bank: bankOf(base), now: at('2027-01-20', '07:00').getTime() });
  assert.ok(!plan(['2027-01-20', '07:00'], { review: { due }, doneIds: ['dr-2027-01-20'] }).days[0].items.some((i) => i.id === 'dr-2027-01-20'));
});
test('topics that come back daily leave the longer blocks to the others', () => {
  const list = [{ course: 'CHEM 105', topic: 'Rate laws', last: null, error: '' }, { course: 'MATH 102', topic: 'Diagonalization', last: null, error: '' }];
  const w = plan(['2027-01-18', '07:00'], { topics: list, grades: { courses: [], winter: ['CHEM 105', 'MATH 102'], winterUnits: {} }, review: { banked: { [topicKey('CHEM 105', 'Rate laws')]: '2027-01-12' } } });
  const r = w.days.flatMap((d) => d.items.filter((i) => i.kind === 'review')); assert.deepEqual(r.map((i) => i.title), ['Review: MATH 102 · Diagonalization']); assert.equal(r[0].end - r[0].at, 40 * 60e3);
});
test('one review earns one drop even with a long paper problem, and a solved example is not a right answer', () => {
  const s = Date.UTC(2027, 0, 11, 20), a = (m, x) => ({ at: s + m * 60e3, ok: true, r: 5, ...x });
  assert.equal(earnings({ controls: { quiz: { a: a(0, { s: 'q' }), b: a(9, { s: 'solve' }) } }, data: {} }).length, 1);
  assert.equal(earnings({ controls: { quiz: { a: a(0, { s: 'q' }), b: a(1, { s: 'ex' }) } }, data: {} }).length, 0);
});
test('older topics count as study time', () => {
  const t = at('2027-01-11', '15:00').getTime(), log = studyLog({ controls: { quiz: { 'x~2027-01-11': { at: t - 6 * 60e3, ok: true } }, doneAt: { 'dr-2027-01-11': t } } });
  assert.deepEqual([log[0].m, log[0].t], [7, 'Older topics']);
});
