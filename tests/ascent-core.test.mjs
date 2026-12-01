import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MILESTONES, altKm, fmtKm, newRun, answer, pickNext, grade, shuffleOptions,
} from '../public/ascent/core.js';

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} !~ ${b}`);

test('milestones table', () => {
  assert.equal(MILESTONES.length, 7);
  assert.deepEqual(MILESTONES.map(m => m.p), [0, 0.10, 0.26, 0.40, 0.60, 0.80, 1.0]);
  assert.equal(MILESTONES[0].n, 'Launch pad');
  assert.equal(MILESTONES[2].n, 'Kármán line');
  assert.equal(MILESTONES[6].km, 225e6);
  assert.equal(MILESTONES[1].f, 'About three quarters of the air is below you.');
  assert.equal(MILESTONES[6].f, 'Radio takes about 12.5 minutes on average.');
});

test('altKm', () => {
  assert.equal(altKm(0), 0);
  assert.equal(altKm(0.10), 12);
  assert.equal(altKm(0.26), 100);
  assert.equal(Math.round(altKm(0.60)), 35786);
  assert.equal(altKm(1), 225e6);
  assert.equal(altKm(0.05), 6);
  const mid = altKm(0.33);
  assert.ok(mid > 100 && mid < 408);
});

test('fmtKm', () => {
  assert.equal(fmtKm(8.4), '8.4 km');
  assert.equal(fmtKm(35786), '35,786 km');
  assert.equal(fmtKm(384400), '384,400 km');
  assert.equal(fmtKm(225e6), '225.0 million km');
});

test('correct answer gain uses speed factor', () => {
  const r = answer(newRun(), true, 1, 1000);
  near(r.run.p, 0.032 * 1.35);
  assert.equal(r.run.combo, 1);
  assert.equal(r.crash, false);
  near(r.gainKm, altKm(r.run.p) - altKm(0));
  const slow = answer(newRun(), true, 6, 0);
  near(slow.run.p, 0.032 * 0.5);
  assert.ok(slow.run.p > 0);
});

test('gain uses combo before the answer and caps at 10', () => {
  let run = { ...newRun(), combo: 3, p: 0.01 };
  near(answer(run, true, 1.6 * 2.5 - 2.5 * 0 /*sf irrelevant*/, 0).run.p - 0.01,
    0.032 * Math.min(1.6, Math.max(0.5, 1.6 - (1.6 * 2.5) / 4)) * (1 + 3 * 0.08));
  run = { ...newRun(), combo: 25, p: 0.01 };
  near(answer(run, true, 0, 0).run.p - 0.01, 0.032 * 1.6 * (1 + 10 * 0.08));
});

test('guessing scores lower than knowing', () => {
  let g = newRun();
  [true, false, false, true].forEach((ok, i) => { g = answer(g, ok, 0.5, i * 1000).run; });
  let k = newRun();
  for (let i = 0; i < 4; i++) k = answer(k, true, 5, i * 1000).run;
  assert.ok(g.p < k.p);
});

test('one wrong stalls, resets combo, no crash', () => {
  let run = { ...newRun(), combo: 4, p: 0.2 };
  const r = answer(run, false, 2, 5000);
  assert.equal(r.crash, false);
  assert.equal(r.run.combo, 0);
  assert.equal(r.run.stallUntil, 6400);
  assert.equal(r.run.wrongRun, 1);
  assert.equal(r.run.p, 0.2);
  assert.equal(r.gainKm, 0);
  assert.equal(run.combo, 4); // input not mutated
});

test('two wrong in a row crash back to last milestone', () => {
  let run = { ...newRun(), p: 0.3, ms: 2 };
  const a = answer(run, false, 2, 0);
  const b = answer(a.run, false, 2, 100);
  assert.equal(b.crash, true);
  assert.equal(b.run.p, 0.26);
  assert.equal(b.run.combo, 0);
  assert.equal(b.run.wrongRun, 0);
  assert.equal(b.run.crashed, true);
  const c = answer(b.run, true, 2, 200);
  assert.equal(c.run.crashed, false);
  assert.equal(c.run.wrongRun, 0);
});

test('crash with no milestone passed goes to pad', () => {
  const a = answer(newRun(), false, 2, 0);
  const b = answer(a.run, false, 2, 0);
  assert.equal(b.run.p, 0);
});

test('crossing a milestone', () => {
  const run = { ...newRun(), p: 0.09 };
  const r = answer(run, true, 1, 0);
  assert.deepEqual(r.crossed, [1]);
  assert.equal(r.run.ms, 1);
  assert.deepEqual(answer(r.run, true, 1, 0).crossed, []);
});

test('p is clamped to 1', () => {
  const r = answer({ ...newRun(), p: 0.99, ms: 5, combo: 10 }, true, 0, 0);
  assert.equal(r.run.p, 1);
  assert.deepEqual(r.crossed, [6]);
});

const mk = id => ({ id, course: 'c', set: 's', front: 'f' + id, answer: 'a', wrong: ['x', 'y', 'z'], why: 'w' });
const cards = ['a', 'b', 'c', 'd', 'e', 'f'].map(mk);

test('pickNext null when fewer than 4 cards', () => {
  assert.equal(pickNext(cards.slice(0, 3), {}, []), null);
});

test('pickNext never returns recent[0]', () => {
  for (let i = 0; i < 200; i++) {
    const c = pickNext(cards, {}, ['a'], Math.random);
    assert.notEqual(c.id, 'a');
  }
  // extreme rnd values too
  assert.notEqual(pickNext(cards, {}, ['a'], () => 0).id, 'a');
  assert.notEqual(pickNext(cards, {}, ['a'], () => 0.999999).id, 'a');
});

test('pickNext returns overdue box-1 card deterministically', () => {
  const boxes = {};
  for (const c of cards) boxes[c.id] = { b: 4, seen: 5 };
  boxes.e = { b: 1, seen: 2 };
  boxes.f = { b: 1, seen: 2 };
  // recent most recent first: e at index 3, f at index 4 -> highest index wins
  const recent = ['a', 'b', 'c', 'e', 'f'];
  for (const r of [0, 0.5, 0.99]) assert.equal(pickNext(cards, boxes, recent, () => r).id, 'f');
  // index < 3 is not overdue
  const notYet = pickNext(cards, boxes, ['a', 'b', 'e'], () => 0);
  assert.notEqual(notYet.id, 'a');
  // never-seen box-1 card is not overdue
  boxes.e = { b: 1, seen: 0 };
  boxes.f = { b: 4, seen: 5 };
  // weighted draw with rnd 0 lands on 'b'; an overdue 'e' would win if the seen guard were missing
  assert.equal(pickNext(cards, boxes, ['a', 'b', 'c', 'e'], () => 0).id, 'b');
});

test('pickNext weights favour low boxes', () => {
  const boxes = { a: { b: 4, seen: 3 }, b: { b: 4, seen: 3 }, c: { b: 4, seen: 3 }, d: { b: 4, seen: 3 }, e: { b: 4, seen: 3 }, f: { b: 4, seen: 3 } };
  boxes.f = { b: 2, seen: 3 };
  // recent[0]='a' excluded; weights b:1 c:1 d:1 e:1 f:4 -> total 8; rnd 0.99 hits f
  assert.equal(pickNext(cards, boxes, ['a'], () => 0.99).id, 'f');
  assert.equal(pickNext(cards, boxes, ['a'], () => 0).id, 'b');
});

test('grade', () => {
  const boxes = { x: { b: 3, seen: 2 } };
  const up = grade(boxes, 'x', true);
  assert.deepEqual(up.x, { b: 4, seen: 3 });
  assert.equal(grade(up, 'x', true).x.b, 4);
  assert.deepEqual(grade(boxes, 'x', false).x, { b: 1, seen: 3 });
  assert.deepEqual(boxes.x, { b: 3, seen: 2 }); // not mutated
  assert.deepEqual(grade({}, 'n', true).n, { b: 2, seen: 1 });
});

test('shuffleOptions', () => {
  const c = mk('q');
  const opts = shuffleOptions(c, Math.random);
  assert.equal(opts.length, 4);
  assert.deepEqual([...opts].sort(), ['a', 'x', 'y', 'z']);
  assert.deepEqual(shuffleOptions(c, () => 0.999999), ['a', 'x', 'y', 'z']);
  assert.notDeepEqual(shuffleOptions(c, () => 0), ['a', 'x', 'y', 'z']);
});
