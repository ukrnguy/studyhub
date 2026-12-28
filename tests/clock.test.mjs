import test from 'node:test';
import assert from 'node:assert/strict';
import { backFrom, elapsed, hms, isSaved, liveToday, midnight, monday, reconcile, share, splitAtMidnight, togglePause, totals, unshare } from '../public/clock.js';
import { basis, factor, finishedTasks, kindOf } from '../scripts/guess.mjs';

const MIN = 60e3, H = 60 * MIN, at = (s) => Date.parse(`${s}:00-06:00`);
const NOW = at('2027-01-20T15:00');   // a Wednesday

test('elapsed leaves out pauses, time taken off, and a stretch since the page was hidden', () => {
  const f = { start: 0, off: 5 * MIN };
  assert.equal(elapsed(f, 30 * MIN), 25 * MIN);
  assert.equal(elapsed({ ...f, paused: 20 * MIN }, 30 * MIN), 15 * MIN);
  assert.equal(elapsed({ ...f, hid: 10 * MIN }, 30 * MIN), 5 * MIN);
});

test('pause and resume, and a pause mark never survives a resume', () => {
  const p = togglePause({ start: 0, asked: 1 }, 10 * MIN), g = togglePause(p, 14 * MIN);
  assert.equal(elapsed(g, 20 * MIN), 16 * MIN); assert.ok(!g.paused && !g.asked);
});

test('coming back: a glance away is forgiven, a real gap is left out and asked about', () => {
  assert.equal(backFrom({ start: 0, hid: 10 * MIN }, 10 * MIN + 9e3).off, undefined);
  const g = backFrom({ start: 0, hid: 10 * MIN }, 30 * MIN);
  assert.equal(g.off, 20 * MIN); assert.equal(g.away, 20 * MIN); assert.equal(g.hid, undefined);
});

test('days turn at midnight in Edmonton, weeks on Monday', () => {
  assert.equal(midnight(NOW), at('2027-01-20T00:00')); assert.equal(midnight(at('2027-01-20T00:00')), at('2027-01-20T00:00'));
  assert.equal(monday(NOW), at('2027-01-18T00:00')); assert.equal(monday(at('2027-01-24T23:59')), at('2027-01-18T00:00'));
});

test('totals: today, this week, and last week up to the same moment', () => {
  const log = [{ s: at('2027-01-20T09:00'), m: 50 }, { s: at('2027-01-18T20:00'), m: 60 }, { s: at('2027-01-13T10:00'), m: 45 }, { s: at('2027-01-13T19:00'), m: 90 }, { s: at('2027-01-17T12:00'), m: 30 }, { s: at('2027-01-19T12:00'), m: 400 }];
  assert.deepEqual(totals(log, NOW), { today: 50, week: 290, before: 45 });
});

test('a session past midnight is split between the two days', () => {
  const e = { s: at('2027-01-20T23:30'), m: 75, f: 1, p: 0 }, now = at('2027-01-21T00:45'), two = splitAtMidnight(e, now);
  assert.deepEqual(two.map((x) => [x.s, x.m, x.f]), [[e.s, 30, 0], [at('2027-01-21T00:00'), 45, 1]]);
  assert.ok(isSaved(two, e.s)); assert.equal(liveToday({ start: e.s }, now), 45 * MIN);
  assert.equal(splitAtMidnight({ ...e, m: 33 }, at('2027-01-21T00:03')).length, 1);
});

test('one clock on two devices', () => {
  const f = { start: 100, by: 'a', rev: 5 };
  assert.equal(reconcile(null, null), 'none');
  assert.equal(reconcile(null, f), 'adopt');
  assert.equal(reconcile(null, f, { ended: 100 }), 'none');              // just finished here, the shared copy is behind
  assert.equal(reconcile(null, f, { log: [{ s: 100 }] }), 'none');
  assert.equal(reconcile(null, { start: 100, planned: 25 }), 'none');    // written by an older version
  assert.equal(reconcile(f, null), 'push');                              // never dropped unless its minutes are saved
  assert.equal(reconcile(f, null, { log: [{ s: 100 }] }), 'drop');
  assert.equal(reconcile(f, { ...f, rev: 9, paused: 1 }), 'adopt');
  assert.equal(reconcile({ ...f, rev: 9 }, f), 'none');
  assert.equal(reconcile(f, { start: 200, by: 'b', rev: 9 }), 'save');
  assert.equal(reconcile({ ...f, rev: 10 }, { start: 200, by: 'b', rev: 9 }), 'push');
});

test('the shared copy clears old marks and reads back the same', () => {
  const f = { start: 100, planned: 0, title: 'Studying', by: 'a', rev: 3 };
  assert.equal(share(f).paused, 0); assert.equal(share(f).hid, 0); assert.deepEqual(unshare(share(f)), f);
  assert.ok(Object.values(share(f)).every((v) => v !== undefined));
});

test('hours, minutes and seconds', () => { assert.equal(hms(2 * H + 5 * MIN + 9e3), '2:05:09'); assert.equal(hms(0), '0:00:00'); });

// ---------- time guesses ----------
const run = (i, t, c, m, f = 0, s = 1) => ({ i, t, c, m, f, s, p: 60 });
test('a task done in three sittings is learned from all three, and only once it is closed', () => {
  const log = [run('1', 'MATH 101 — Quiz 3', 'MATH 101', 50), run('1', 'MATH 101 — Quiz 3', 'MATH 101', 50), run('1', 'MATH 101 — Quiz 3', 'MATH 101', 20, 1), run('2', 'MATH 101 — Quiz 4', 'MATH 101', 200)];
  const done = finishedTasks(log, new Set(['2']));
  assert.equal(done.length, 1); assert.equal(done[0].min, 120); assert.equal(done[0].ratio, 2);
  assert.equal(finishedTasks(log, new Set(['2']), { 1: 40 })[0].ratio, 3);   // its own "Minutes:" line was the guess
});

test('the factor starts at 1.25, moves with evidence, and other courses count half', () => {
  assert.equal(factor([], 'MATH 101 — Quiz 3', 'MATH 101'), 1.25);
  const quiz = (course) => Array.from({ length: 4 }, () => ({ kind: 'quiz', course, ratio: 2, min: 120 }));
  const same = factor(quiz('MATH 101'), 'MATH 101 — Quiz 3', 'MATH 101'), other = factor(quiz('MATH 100'), 'MATH 101 — Quiz 3', 'MATH 101');
  assert.ok(same > other && other > 1.25 && same < 2, `${same} ${other}`);
  assert.equal(factor(quiz('MATH 101'), 'MATH 101 lab report', 'MATH 101'), 1.25);
  assert.deepEqual(basis([{ kind: 'quiz', course: 'MATH 101', min: 90 }, { kind: 'quiz', course: 'MATH 101', min: 150 }], 'Quiz 9', 'MATH 101'), { n: 2, lo: 90, hi: 150 });
  assert.equal(kindOf('PHYS 130 — HW 10'), 'homework'); assert.equal(kindOf('CHEM 103 postlab assignment'), 'report');
});
