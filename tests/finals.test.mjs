import test from 'node:test';
import assert from 'node:assert/strict';
import { qState, packStats, nextQuestion, topicStats, timedOpen, campaign, daysLeft, countdown, clock, scoreOf, parseScan, markPrompt , tryNextModel, keepFirst } from '../public/finals/core.js';
import * as C2 from '../public/finals/core.js';
import { loadPacks } from '../scripts/finals.mjs';

const packs = loadPacks();
const pack = packs.find((p) => p.id === 'math100-mock1');
const q1 = pack.questions[0];
const at = Date.parse('2026-12-05T20:00:00-06:00');

test('mock 1 has 20 parts worth 100 and every scheme adds up', () => {
  assert.equal(pack.questions.length, 20);
  assert.equal(pack.questions.reduce((n, q) => n + q.marks, 0), 100);
  for (const q of pack.questions) assert.ok(q.review.length && q.tips.length && q.solution.length && q.answer, q.id);
});
test('every question has balanced $ math', () => {
  for (const q of pack.questions) for (const t of [q.q, q.answer, q.trap, q.keyfix || '', ...q.review, ...q.tips, ...q.solution, ...q.scheme.map((l) => l.t)]) assert.equal((t.split('$').length - 1) % 2, 0, q.id + ' ' + t);
});
test('question states', () => {
  assert.equal(qState(q1), 'open');
  assert.equal(qState(q1, { s: 3, h: 0 }), 'lost');
  assert.equal(qState(q1, { s: 7, h: 2 }), 'assisted');
  assert.equal(qState(q1, { s: 7, h: 0 }), 'secured');
});
test('stats and next move', () => {
  assert.equal(nextQuestion(pack, {}).id, 'q1');
  const all = Object.fromEntries(pack.questions.map((q) => [q.id, { s: q.marks, h: 0 }]));
  assert.equal(nextQuestion(pack, all), null);
  assert.equal(packStats(pack, all).allSecured, true);
  const some = { ...all, q1: { s: 6, h: 0 }, q7: { s: 2, h: 0 } };
  assert.equal(nextQuestion(pack, some).id, 'q7');
  assert.equal(packStats(pack, some).banked, 94);
  assert.equal(packStats(pack, some).secured, 86);
  assert.equal(topicStats(pack, some)[0].topic, 'Sigma notation');
});
test('dates run on Edmonton time', () => {
  assert.equal(daysLeft('2026-12-09', at), 4);
  assert.equal(countdown(at + 90061e3, at).d, 1);
  assert.equal(clock(7200e3), '2:00:00');
  const c = campaign('2026-12-09', at);
  assert.equal(c.length, 5);
  assert.equal(c[0].today, true);
  assert.equal(c.at(-1).order, 'Exam day');
});
test('timed runs open when secured or two days out', () => {
  assert.equal(timedOpen({ allSecured: false }, 4), false);
  assert.equal(timedOpen({ allSecured: false }, 2), true);
  assert.equal(timedOpen({ allSecured: true }, 9), true);
});
test('scan replies: good ones tick lines, bad ones throw', () => {
  const r = parseScan('```json\n{"lines":[{"line":1,"awarded":true},{"line":2,"awarded":"yes"},{"line":99,"awarded":true}]}\n```', q1);
  assert.deepEqual(r.ticks, [true, false, false, false, false, false]);
  assert.equal(scoreOf(q1, r.ticks), 1);
  assert.throws(() => parseScan('sorry', q1));
  assert.throws(() => parseScan('{"total":7}', q1));
  assert.match(markPrompt(q1), /PAST practice exam/);
});

test('a slow, full or missing model falls through to the next; a refused one does not', () => {
  for (const m of ['Request aborted', 'signal is aborted without reason', 'timeout', '[429] quota', '[404] model not found', '[503] overloaded']) assert.equal(tryNextModel(m), true, m);
  assert.equal(tryNextModel('[401] Firebase App Check token is invalid'), false);
});

test('pace, xp and rank come out of the saved records', () => {
  const q = pack.questions[0], par = C2.parSec(pack, q);
  assert.equal(par, q.marks * 72);
  const full = { s: q.marks, h: 0, at, tries: 1, sec: par - 5 };
  assert.deepEqual(C2.medalsOf(q, full, par).map((m) => m.id), ['flawless', 'fast']);
  assert.deepEqual(C2.medalsOf(q, { ...full, tries: 2, sec: par + 50 }, par).map((m) => m.id), ['comeback']);
  assert.ok(C2.xpOfQuestion(pack, q, full) > C2.xpOfQuestion(pack, q, { s: q.marks, h: 2, at }));
  assert.equal(C2.xpOfQuestion(pack, q, undefined), 0);
  assert.equal(C2.rankOf(0).name, 'Level 1');
  assert.equal(C2.rankOf(1400).name, 'Level 4');
  assert.equal(C2.rankOf(99999).next, null);
  const r = C2.rankOf(500); assert.equal(r.name, 'Level 2'); assert.equal(r.toNext, 300);
});
test('chain breaks on the first slip; streak counts days back from today', () => {
  const [a, b, c] = pack.questions;
  const items = [{ q: a, rec: { s: a.marks, h: 0, at: 1000 } }, { q: b, rec: { s: 0, h: 0, at: 2000 } }, { q: c, rec: { s: c.marks, h: 0, at: 3000 } }];
  assert.equal(C2.chainOf(items), 1);
  const day = 86400e3;
  assert.equal(C2.streakDays([at, at - day, at - 2 * day], at), 3);
  assert.equal(C2.streakDays([at - day, at - 2 * day], at), 2);
  assert.equal(C2.streakDays([at - 3 * day], at), 0);
});
test('mistake log keeps the lines lost most often', () => {
  const q = pack.questions[0];
  const log = C2.mistakeLog(pack, { [q.id]: { s: 0, lc: { 0: 3, 1: 1 }, lost: [0] } });
  assert.equal(log[0].count, 3); assert.equal(log[0].idx, 0); assert.equal(log.length, 2);
});
test('lap marks turn into seconds per question', () => {
  const secs = C2.lapSecs({ 0: { q: 'q1', at: 1e3 }, 1: { q: 'q2', at: 61e3 }, 2: { q: 'q3', at: 151e3 } }, 211e3);
  assert.deepEqual(secs, { q1: 60, q2: 90, q3: 60 });
});
test('backfill turns lock times into sessions and does not double count', () => {
  const m = 60e3, t0 = at;
  const stamps = [t0, t0 + 20 * m, t0 + 45 * m, t0 + 600 * m];   // one session of about 45 min, then one alone later
  const plan = C2.backfillPlan(stamps, []);
  assert.equal(plan.length, 2);
  assert.ok(plan[0].m >= 60 && plan[0].m <= 75, String(plan[0].m));
  const again = C2.backfillPlan(stamps, [{ t: 'Finals Mode', s: t0 - 20 * m, m: plan[0].m }, { t: 'Finals Mode', s: t0 + 580 * m, m: plan[1].m }]);
  assert.equal(again.length, 0);
});

test('packs: drills carry their source exam, seen tags are plain strings', async () => {
  const { loadPacks } = await import('../scripts/finals.mjs');
  const packs = loadPacks();
  assert.ok(packs.some((p) => p.kind === 'drill'));
  for (const p of packs) for (const q of p.questions) {
    if (p.kind === 'drill') assert.ok(q.from, `${p.id} ${q.id} needs from`);
    for (const s of q.seen || []) assert.equal(typeof s, 'string');
  }
  const ids = packs.map((p) => p.id); assert.equal(new Set(ids).size, ids.length);
});

test('engg130 mock 1: 24 multiple-choice parts worth 96, figures exist, one scheme line each', async () => {
  const { existsSync } = await import('node:fs');
  const p = packs.find((x) => x.id === 'engg130-mock1');
  assert.equal(p.questions.length, 24);
  assert.equal(p.total, 96);
  assert.ok(existsSync(new URL('../public/finals/' + p.sheet, import.meta.url)));
  for (const q of p.questions) {
    for (const f of [].concat(q.fig || [])) assert.ok(existsSync(new URL('../public/finals/' + f, import.meta.url)), q.id + ' ' + f);
    assert.equal(q.scheme.length, 1, q.id);
  }
});

test('encmp100 packs: both sample-final parts, every question a five-way choice keyed to a real option', async () => {
  const { existsSync } = await import('node:fs');
  const en = packs.filter((x) => x.course === 'ENCMP 100');
  assert.deepEqual(en.map((p) => [p.id, p.questions.length, p.total]), [['encmp100-p1', 60, 180], ['encmp100-p2', 30, 120]]);
  for (const p of en) for (const q of p.questions) {
    assert.equal(q.marks, p.id === 'encmp100-p1' ? 3 : 4, q.id);
    assert.ok(q.choices.length >= 4 && q.choices.length <= 5, q.id);
    const key = q.scheme[0].t.match(/^Correct choice \(([a-e])\)$/);
    assert.ok(key && 'abcde'.indexOf(key[1]) < q.choices.length, p.id + ' ' + q.id);
    assert.ok(q.answer.startsWith(`(${key[1]})`), q.id);
    assert.ok(q.review.length && q.tips.length && q.solution.length && q.trap && q.topic, q.id);
    for (const f of [].concat(q.fig || [])) assert.ok(existsSync(new URL('../public/finals/' + f, import.meta.url)), q.id + ' ' + f);
  }
  assert.ok(markPrompt(en[0].questions[0]).includes('(e) np.sqrt(a**2 + b**2)'));
});

test('chem103 packs: two mocks and four drills, all with a data sheet and existing figures', async () => {
  const { existsSync } = await import('node:fs');
  const ch = packs.filter((x) => x.course === 'CHEM 103');
  assert.equal(ch.length, 6);
  assert.equal(ch.filter((x) => x.kind === 'drill').length, 4);
  assert.equal(ch.find((x) => x.id === 'chem103-mock1').total, 100);
  assert.equal(ch.find((x) => x.id === 'chem103-mock3').total, 100);
  for (const p of ch) {
    assert.ok(existsSync(new URL('../public/finals/' + p.sheet, import.meta.url)), p.id);
    for (const q of p.questions) for (const f of [].concat(q.fig || [], q.solFig || [])) assert.ok(existsSync(new URL('../public/finals/' + f, import.meta.url)), q.id + ' ' + f);
  }
});

test('mission report: exam over and totals from saved answers', () => {
  const f = { code: 'MATH 100', date: '2026-12-09', start: '08:30', hours: 3 };
  assert.equal(C2.examOver(f, Date.parse('2026-12-09T11:00:00-06:00')), false);
  assert.ok(C2.examOver(f, Date.parse('2026-12-09T11:31:00-06:00')));
  const pack = { id: 'p', course: 'MATH 100', minutes: 60, total: 10, questions: [
    { id: 'a', n: '1', marks: 4, topic: 'T1', scheme: [{ m: 4, t: 'x' }], seen: ['2019'] },
    { id: 'b', n: '2', marks: 6, topic: 'T2', scheme: [{ m: 6, t: 'y' }] }] };
  const at = Date.parse('2026-12-07T12:00:00-06:00');
  const recs = { a: { s: 4, h: 0, at, sec: 100, tot: 300, tries: 2 }, b: { s: 3, h: 1, at: at + 86400e3, sec: 400, tot: 400, tries: 1, lc: { 0: 2 } } };
  const R = C2.missionReport({ items: [{ pack, recs }], runs: [{ p: 'p', at: at + 3600e3, score: 8, used: 55 }], f, mins: 90 });
  assert.equal(R.secured, 1); assert.equal(R.banked, 7); assert.equal(R.marks, 10); assert.equal(R.attempts, 3); assert.equal(R.hints, 1);
  assert.equal(R.runs.best, 80); assert.equal(R.runs.n, 1); assert.equal(R.seenWorked, 1);
  assert.equal(R.days[R.days.length - 1].exam, true); assert.equal(R.days[0].key, '2026-12-07');
  assert.ok(C2.fieldNotes(R).length >= 3);
  assert.deepEqual(C2.missionReport({ items: [{ pack, recs: {} }], f }).days, []);
});

test('study time stops counting once Finals Mode sits untouched', () => {
  const M = 60e3, t0 = Date.parse('2026-12-08T22:36:00-06:00');
  // A forgotten background tab: the timer still fires about once a minute for five hours, no touches after t0.
  let acc = 0;
  for (let t = t0; t < t0 + 300 * M; t += M) acc += C2.activeMs(t, t + M, t0, 5 * M);
  assert.equal(acc, 5 * M);
  // Solving on paper: up to 90 minutes after the last touch count, then nothing.
  acc = 0;
  for (let t = t0; t < t0 + 300 * M; t += M) acc += C2.activeMs(t, t + M, t0, 90 * M);
  assert.equal(acc, 90 * M);
  // Phone asleep for two hours mid-question, then a touch on return: only 90 minutes count.
  assert.equal(C2.activeMs(t0, t0 + 120 * M, t0, 90 * M), 90 * M);
  // Active use: every second counts.
  assert.equal(C2.activeMs(t0, t0 + 1000, t0 + 500, 5 * M), 1000);
});

test('every multiple-choice question has tappable options keyed to its scheme and answer', () => {
  let n = 0;
  for (const p of packs) for (const q of p.questions) {
    const line = q.scheme.length === 1 && q.scheme[0].t.match(/^(?:Correct choice|Choice) \(([a-fA-F])\)/);
    if (!line) { assert.ok(!q.choices, `${p.id} ${q.id} has options but no choice scheme`); continue; }
    n++;
    assert.ok(C2.isMC(q), `${p.id} ${q.id} needs choices and a key`);
    assert.equal(q.key, line[1], `${p.id} ${q.id} key vs scheme`);
    assert.ok(q.choices.length >= 4 && q.choices.length <= 6, q.id);
    assert.ok(q.answer.includes(`(${q.key})`) || q.answer.includes(`choice (${q.key})`), `${p.id} ${q.id} answer names ${q.key}`);
    assert.ok(!/\s\([a-fA-F]\)\s+\S/.test(q.q.replace(/\(a\) to \(d\)/g, '')), `${p.id} ${q.id} still prints its options in the text`);
    for (const c of q.choices) assert.equal((c.split('$').length - 1) % 2, 0, `${p.id} ${q.id} ${c}`);
  }
  assert.equal(n, 60 + 30 + 24 + 4 + 3 + 7 + 8 + 26 + 19 + 41 + 43 + 50);   // + ENGG 130 diagnosis and theory set, + PHYS 130 Dec 2025 and Dec 2019 finals
});

test('multiple choice grading: a tap ticks the single scheme line only when it hits the key', () => {
  const q = { choices: ['0', '1', '2', '3', '4', 'none'], key: 'D', scheme: [{ m: 4, t: 'Choice (D)' }], marks: 4 };
  assert.equal(C2.mcKey(q), 3);
  assert.equal(C2.mcLabel(q, 5), 'F');
  assert.equal(scoreOf(q, C2.mcTicks(q, 3)), 4);
  assert.equal(scoreOf(q, C2.mcTicks(q, 2)), 0);
  assert.equal(scoreOf(q, C2.mcTicks(q, undefined)), 0);
  assert.equal(C2.mcLabel({ ...q, key: 'b' }, 1), 'b');
  assert.equal(C2.isMC({ ...q, key: 'G' }), false);
  assert.equal(C2.isMC({ q: 'x', scheme: [] }), false);
});

test('ENGG 130 intel: review weeks in the instructor order, Trusses flagged below the class', async () => {
  const { loadIntel } = await import('../scripts/finals.mjs');
  const intel = loadIntel()['ENGG 130'];
  assert.ok(intel && intel.asOf);
  const P = C2.intelPlan(intel);
  assert.deepEqual(P.review.map((w) => w.w), [7, 8, 6, 4, 3]);
  assert.equal(P.review[0].weakLab, true);
  assert.equal(P.rest[0].w, 1);                       // Lab 1 is the weakest week outside the review list
  assert.ok(!P.rest.some((w) => w.w === 12));         // Friction has no released mark yet
  assert.deepEqual(C2.intelPlan(null), { review: [], rest: [] });
});

test('ENGG 130 MarkAssist packs: picked (8) and bank (26), each question tied to a course week with its figure', async () => {
  const { existsSync } = await import('node:fs');
  const picked = packs.find((p) => p.id === 'engg130-picked'), bank = packs.find((p) => p.id === 'engg130-bank');
  assert.equal(picked.questions.length, 8); assert.equal(bank.questions.length, 26);
  assert.equal(picked.questions[0].week, 7);                     // MarkAssist's plan: Trusses first
  for (const p of [picked, bank]) for (const q of p.questions) {
    assert.ok(p.weeks.includes(q.week), q.id);
    assert.ok(existsSync(new URL(`../public/finals/${q.fig}`, import.meta.url)), q.fig);
    assert.ok(q.from.includes(`Week ${q.week} Example`), q.id);
  }
});

test('ENGG 130 diagnosis: 19 keyed questions over seven areas, first-try scoring and the verdict thresholds', async () => {
  const { existsSync } = await import('node:fs');
  const p = packs.find((x) => x.id === 'engg130-diag');
  assert.equal(p.questions.length, 19); assert.equal(p.total, 76); assert.ok(p.diag);
  for (const q of p.questions) {
    assert.ok(C2.isMC(q) && q.area && q.from && q.solution.length && q.trap, q.id);
    assert.ok(!/\((a|b|c|d)\)\s/.test(q.q), q.id);
    for (const t of [q.q, q.answer, q.trap, ...q.solution, ...q.choices]) assert.equal((t.split('$').length - 1) % 2, 0, q.id + ' ' + t);
    for (const f of [].concat(q.fig || [])) assert.ok(existsSync(new URL('../public/finals/' + f, import.meta.url)), f);
  }
  const areas = C2.diagnose(p, {}).areas;
  assert.deepEqual(areas.map((a) => [a.area, a.n]), [['Support reactions', 2], ['Trusses', 3], ['Internal forces and hinges', 2], ['Shear and moment diagrams', 4], ['Centroids', 2], ['Moments of inertia', 3], ['Friction', 3]]);
  const right = (q) => ({ s: q.marks, h: 0, sec: 60, tries: 1, f: { s: q.marks, h: 0, sec: 60 } });
  const all = Object.fromEntries(p.questions.map((q) => [q.id, right(q)]));
  let D = C2.diagnose(p, all);
  assert.equal(D.pct, 100); assert.equal(D.verdict.level, 'shift');
  // A redo cannot hide a miss: the first try was wrong, the record now shows full marks.
  const redo = { ...all, d3: { s: 4, h: 0, sec: 60, tries: 2, f: { s: 0, h: 0, sec: 60 } }, d4: { s: 0, h: 0, sec: 60, tries: 1, f: { s: 0, h: 0, sec: 60 } } };
  D = C2.diagnose(p, redo);
  assert.equal(D.areas[1].pct, 33); assert.equal(D.areas[1].state, 'weak'); assert.equal(D.verdict.level, 'patch');
  // Old records without f count only if never retried.
  assert.equal(C2.firstTry({ s: 4, h: 0, tries: 2 }).s, 0);
  assert.equal(C2.firstTry({ s: 4, h: 0, tries: 1 }).s, 4);
  // Hinted or slow (over 2x par of 221 s) is half credit.
  D = C2.diagnose(p, { ...all, d8: { s: 4, h: 1, sec: 60, f: { s: 4, h: 1, sec: 60 } }, d9: { s: 4, h: 0, sec: 500, f: { s: 4, h: 0, sec: 500 } } });
  assert.equal(D.areas[3].shaky, 2); assert.equal(D.areas[3].pct, 75); assert.equal(D.verdict.level, 'shift');
  // Half wrong everywhere: keep studying.
  const half = Object.fromEntries(p.questions.map((q, i) => [q.id, i % 2 ? right(q) : { s: 0, h: 0, tries: 1, f: { s: 0, h: 0, sec: 60 } }]));
  assert.equal(C2.diagnose(p, half).verdict.level, 'study');
  assert.equal(C2.diagnose(p, { d1: all.d1 }).verdict, null);
});

test('ENGG 130 theory set: exam-list weeks 6 to 12, every question a keyed four-way choice', () => {
  const p = packs.find((x) => x.id === 'engg130-theory');
  assert.equal(p.total, p.questions.length * 2);
  assert.deepEqual([...new Set(p.questions.map((q) => q.week))].sort((a, b) => a - b), [6, 7, 8, 9, 10, 11, 12]);
  for (const q of p.questions) {
    assert.ok(C2.isMC(q) && q.choices.length === 4 && q.from && p.weeks.includes(q.week), q.id);
    assert.ok(q.answer.startsWith(`(${q.key})`), q.id);
    for (const t of [q.q, q.answer, q.trap, ...q.solution, ...q.choices, ...q.review, ...q.tips]) assert.equal((t.split('$').length - 1) % 2, 0, q.id + ' ' + t);
  }
});

test('phys130 Dec 2025 final: 43 one-mark MCQ in 180 min, every figure exists, all $ balanced', async () => {
  const { existsSync } = await import('node:fs');
  const p = packs.find((x) => x.id === 'phys130-2025');
  assert.ok(p && p.course === 'PHYS 130');
  assert.equal(p.questions.length, 43);
  assert.equal(p.total, 43);
  assert.equal(p.minutes, 180);
  for (const q of p.questions) {
    assert.equal(q.marks, 1, q.id);
    assert.ok(C2.isMC(q) && q.choices.length === 5, q.id);
    assert.ok(q.answer.startsWith(`(${q.key})`) && q.trap && q.topic, q.id);
    for (const t of [q.q, q.answer, q.trap, ...q.solution, ...q.choices, ...q.review, ...q.tips]) assert.equal((t.split('$').length - 1) % 2, 0, q.id + ' ' + t);
    for (const f of [].concat(q.fig || [], q.solFig || [])) assert.ok(existsSync(new URL('../public/finals/' + f, import.meta.url)), q.id + ' ' + f);
  }
  // keys highlighted on the student's copy of the paper
  for (const [n, k] of [[1, 'C'], [9, 'C'], [25, 'C'], [30, 'E'], [40, 'E']]) assert.equal(p.questions[n - 1].key, k, 'Q' + n);
});

test('phys130 Dec 2019 final: 50 one-mark MCQ in 180 min, each with an exam tip, figures exist, keys match the arithmetic', async () => {
  const { existsSync } = await import('node:fs');
  const p = packs.find((x) => x.id === 'phys130-2019');
  assert.ok(p && p.course === 'PHYS 130');
  assert.equal(p.questions.length, 50);
  assert.equal(p.total, 50);
  assert.equal(p.minutes, 180);
  for (const q of p.questions) {
    assert.equal(q.marks, 1, q.id);
    assert.ok(C2.isMC(q) && q.choices.length === 5 && new Set(q.choices).size === 5, q.id);
    assert.ok(q.answer === `(${q.key}) ${q.choices['abcde'.indexOf(q.key)]}` && q.trap && q.topic && q.exam, q.id);
    for (const t of [q.q, q.answer, q.trap, q.exam, ...q.solution, ...q.choices, ...q.review, ...q.tips]) assert.equal((t.split('$').length - 1) % 2, 0, q.id + ' ' + t);
    for (const f of [].concat(q.fig || [], q.solFig || [])) assert.ok(existsSync(new URL('../public/finals/' + f, import.meta.url)), q.id + ' ' + f);
  }
  // numeric keys recomputed from the givens; the keyed option must be the closest one
  const { PI, sin, tan, asin, sqrt, log } = Math, rad = PI / 180;
  const shift = (n) => 100 * tan(asin(1.33 * sin(30 * rad) / n));
  const want = { 1: 20, 5: 5 * PI / 24, 7: log(10) / 80, 14: 5e-3 / (1.21 * 340 * 1e-9) / (2 * PI), 15: 0.3 * 10 ** 0.7, 16: 4 * sin(0.3 * PI), 17: 1.44, 18: 343 * 207 / 1847,
    19: 5000 / tan(asin(1 / 1.5)) / 495, 23: 5 * 340 / (4 * 0.048), 24: asin(sin(40 * rad) * sin(60 * rad)) / rad, 29: 100 / 7.25, 34: 2 * 50e-6 / 500e-9 / 12, 36: 1320 / 2.8,
    38: 100 * 0.5 * 0.75 * 0.25, 40: shift(1.61) - shift(1.65), 45: 7, 46: 1.22 * 550e-9 / 0.48e-6 / 2, 47: 1.15, 48: 7, 49: 1.25 };
  for (const [n, v] of Object.entries(want)) {
    const q = p.questions[n - 1], nums = q.choices.map((c) => parseFloat(c.replace(/[$,]/g, ''))).map((x, i) => (n === '1' && i === 4 ? 100 : x));
    const best = nums.reduce((b, x, i) => (Math.abs(x - v) < Math.abs((nums[b] ?? Infinity) - v) || Number.isNaN(nums[b]) ? i : b), 0);
    assert.equal('abcde'[best], q.key, `Q${n}: ${v} against ${q.choices}`);
  }
});
test('the first try is kept when a question is redone, also for records from before it was stored', () => {
  assert.deepEqual(keepFirst(undefined, { s: 2, h: 0, sec: 9 }), { f: { s: 2, h: 0, sec: 9 } });
  assert.deepEqual(keepFirst({ s: 5, f: { s: 1, h: 0, sec: 4 }, tries: 3 }, { s: 5, h: 0, sec: 9 }), { f: { s: 1, h: 0, sec: 4 } });
  assert.deepEqual(keepFirst({ s: 1, h: 1, sec: 30, tries: 1 }, { s: 5, h: 0, sec: 9 }), { f: { s: 1, h: 1, sec: 30 } });
  assert.deepEqual(keepFirst({ s: 3, tries: 2 }, { s: 5, h: 0, sec: 9 }), {});   // the first one is already lost
});
