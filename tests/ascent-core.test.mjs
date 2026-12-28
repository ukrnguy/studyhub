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

test('fmtKm rounds over the edge cleanly', () => {
  assert.equal(fmtKm(99.97), '100 km');
  assert.equal(fmtKm(999999.7), '1.0 million km');
  assert.equal(fmtKm(4.5e9), '4.5 billion km');
  assert.equal(fmtKm(4.24 * 9.4607e12), '4.2 light-years');
  assert.equal(fmtKm(2.5e6 * 9.4607e12), '2.5 million light-years');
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

test('the climb goes on past Mars', () => {
  const r = answer({ ...newRun(), p: 0.99, ms: 5, combo: 10 }, true, 0, 0);
  assert.ok(r.run.p > 1);
  assert.deepEqual(r.crossed, [6]);
});
test('worlds: evenly spaced, always farther, no end', () => {
  let km = 0;
  for (let i = 1; i < 300; i++) {
    const w = worldAt(i, 9);
    assert.ok(w.km > km && Number.isFinite(w.km), `${i} ${w.n}`); km = w.km;
    assert.equal(worldIndex(w.p), i); assert.equal(worldIndex(w.p - 1e-6), i - 1);
    assert.ok(w.n && w.f && (i <= 6 || w.kind));
    near(altKm(w.p) / w.km, 1);
  }
  assert.equal(worldAt(7).n, 'Jupiter'); assert.equal(worldAt(17, 9).n, 'Uncharted 1');
});
test('uncharted worlds: the same for one flight, different for the next, rare ones about one in six', () => {
  const kinds = s => Array.from({ length: 40 }, (_, i) => worldAt(40 + i, s).kind).join();
  assert.equal(kinds(1), kinds(1)); assert.notEqual(kinds(1), kinds(2));
  let rare = 0; for (let s = 1; s <= 200; s++) for (let i = 40; i < 60; i++) if (worldAt(i, s).rare) rare++;
  assert.ok(rare > 4000 * .13 && rare < 4000 * .19, String(rare));
});
test('surge: about three in ten, small ones most often, and the climb follows', () => {
  let x = 1; const rnd = () => (x = x * 16807 % 2147483647) / 2147483647, n = {};
  for (let i = 0; i < 20000; i++) { const k = surge(rnd); n[k] = (n[k] || 0) + 1; }
  assert.ok(Math.abs((20000 - n[0]) / 20000 - SURGE_ODDS) < .02);
  assert.ok(n[2] > n[3] && n[3] > n[5] && n[5] > n.warp && n.warp > 0);
  const plain = answer({ ...newRun(), p: 1.21, ms: 7 }, true, 2, 0), five = answer({ ...newRun(), p: 1.21, ms: 7 }, true, 2, 0, 6, 5);
  near(five.run.p - 1.21, (plain.run.p - 1.21) * 5);
  const warp = answer({ ...newRun(), p: 1.21, ms: 7 }, true, 2, 0, 6, 'warp');
  assert.deepEqual([warp.run.ms, warp.crossed], [9, [8, 9]]);
});
test('bet: every third world from the Moon; right jumps ahead, wrong falls one world back', () => {
  assert.deepEqual([4, 5, 6, 7, 8, 11].filter(offersBet), [5, 8, 11]);
  const run = { ...newRun(), p: 1.45, ms: 8, combo: 4 };
  const won = betResult(run, true), lost = betResult(run, false);
  assert.deepEqual([won.run.ms, won.run.combo, won.crash], [9, 5, false]); near(won.run.p, 1.6);
  assert.deepEqual([lost.run.ms, lost.run.combo, lost.crash], [7, 0, true]); near(lost.run.p, 1.2);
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

const DAY = 864e5, NOW = 1.8e12;
test('grade: a rested card moves up, a miss drops it, and the time is kept', () => {
  const boxes = { x: { b: 3, seen: 2 } }; // saved before times were kept: counts as rested
  const up = grade(boxes, 'x', true, NOW);
  assert.deepEqual(up.x, { b: 4, seen: 3, t: NOW });
  assert.equal(grade(up, 'x', true, NOW + 30 * DAY).x.b, 4);
  assert.deepEqual(grade(boxes, 'x', false, NOW).x, { b: 1, seen: 3, t: NOW });
  assert.deepEqual(boxes.x, { b: 3, seen: 2 }); // not mutated
  assert.deepEqual(grade({}, 'n', true, NOW).n, { b: 2, seen: 1, t: NOW });
});
test('grade: right answers in one evening do not add up', () => {
  let b = grade({}, 'n', true, NOW);
  for (let i = 1; i < 6; i++) b = grade(b, 'n', true, NOW + i * 60e3);
  assert.deepEqual(b.n, { b: 2, seen: 6, t: NOW });
  assert.equal(grade(b, 'n', true, NOW + DAY).n.b, 3);
});
test('isDue: rest grows with the box; unseen cards are never due', () => {
  assert.equal(isDue(undefined, NOW), false);
  assert.equal(isDue({ b: 1, seen: 1, t: NOW }, NOW), true);
  for (const [b, d] of [[2, 1], [3, 3], [4, 10]]) {
    assert.equal(isDue({ b, seen: 1, t: NOW }, NOW + (d - .5) * DAY), false);
    assert.equal(isDue({ b, seen: 1, t: NOW }, NOW + d * DAY), true);
  }
});
test('deckStats and dueCount', () => {
  const deck = [{ id: 'a', course: 'MATH 100' }, { id: 'b', course: 'MATH 101' }, { id: 'c', course: 'CHEM 103' }, { id: 'd', course: 'ENGG 130' }];
  const boxes = { a: { b: 4, seen: 6, t: NOW }, b: { b: 1, seen: 1, t: NOW }, c: { b: 2, seen: 1, t: NOW - 2 * DAY }, d: { b: 1, seen: 1 } };
  assert.deepEqual(deckStats(deck, boxes, NOW), { total: 4, seen: 4, due: 3, solid: 1 });
  assert.equal(dueCount(deck, boxes, NOW), 2); // ENGG 130 has no deck in the picker
  assert.equal(dueCount(undefined, undefined, NOW), 0);
});
test('modeCards: this term first, the finished course it builds on after', () => {
  const deck = [{ id: 'a', course: 'MATH 100' }, { id: 'b', course: 'MATH 101' }, { id: 'c', course: 'CHEM 103' }];
  assert.deepEqual(modeCards('math100', deck).map(c => [c.id, !!c.now]), [['a', false], ['b', true]]);
  assert.deepEqual(modeCards('nope', deck), []);
});
test('pickNext: due cards lead, new ones follow, resting ones are rare', () => {
  const deck = 'abcdefghijkl'.split('').map(mk), boxes = {};
  for (const id of 'abcd') boxes[id] = { b: 3, seen: 2, t: NOW - 9 * DAY };
  for (const id of 'efgh') boxes[id] = { b: 3, seen: 2, t: NOW };
  const n = { due: 0, fresh: 0, rest: 0 };
  for (let i = 0; i < 1000; i++) { const id = pickNext(deck, boxes, [], () => (i + .5) / 1000, 3, NOW).id; n['abcd'.includes(id) ? 'due' : 'efgh'.includes(id) ? 'rest' : 'fresh']++; }
  assert.deepEqual(n, { due: 620, fresh: 330, rest: 50 });
});

test('shuffleOptions', () => {
  const c = mk('q');
  const opts = shuffleOptions(c, Math.random);
  assert.equal(opts.length, 4);
  assert.deepEqual([...opts].sort(), ['a', 'x', 'y', 'z']);
  assert.deepEqual(shuffleOptions(c, () => 0.999999), ['a', 'x', 'y', 'z']);
  assert.notDeepEqual(shuffleOptions(c, () => 0), ['a', 'x', 'y', 'z']);
});

// ---- difficulty and timing ----
import { worldAt, worldIndex, surge, SURGE_ODDS, offersBet, betResult, isDue, deckStats, dueCount, modeCards, cardSeconds, tierOf, maxTier, promptOf } from '../public/ascent/core.js';
import { readFileSync } from 'node:fs';
const seed = JSON.parse(readFileSync(new URL('../config/deck-seed.json', import.meta.url), 'utf8'));

test('cardSeconds shrinks with height and never drops below 7', () => {
  const s = [0, 1, 2, 3, 4, 5, 6].map(cardSeconds);
  assert.deepEqual(s, [15, 12, 10, 9, 8, 7, 7]);
  assert.equal(cardSeconds(99), 7);
});

test('speed bonus is relative to the card limit', () => {
  const quarter = answer(newRun(), true, 15 * 0.25, 0, 15).run.p;
  const sameAtSix = answer(newRun(), true, 6 * 0.25, 0, 6).run.p;
  near(quarter, sameAtSix);
  assert.ok(answer(newRun(), true, 7, 0, 15).run.p > answer(newRun(), true, 7, 0, 6).run.p);
});

test('every seed card has a tier 1-3, and each course has enough easy cards for the pad', () => {
  for (const c of seed) assert.ok([1, 2, 3].includes(c.tier), c.front);
  for (const course of ['MATH 100', 'CHEM 103']) {
    assert.ok(seed.filter(c => c.course === course && tierOf(c) === 1).length >= 7, course);
  }
  assert.equal(tierOf({ front: 'brand new card' }), 2);
  assert.equal(tierOf({ tier: 3 }), 3);
});

test('maxTier opens up with height', () => {
  assert.deepEqual([0, 1, 2, 3, 6].map(maxTier), [1, 2, 2, 3, 3]);
});

test('pickNext respects the tier cap and opens the deck when too few easy cards', () => {
  const mk = (id, tier) => ({ id, tier, front: id, answer: 'x', wrong: ['a', 'b', 'c'] });
  const deck = [mk('a', 1), mk('b', 1), mk('c', 1), mk('d', 3), mk('e', 3)];
  for (const r of [0, 0.3, 0.6, 0.99]) assert.ok(['a', 'b', 'c'].includes(pickNext(deck, {}, [], () => r, 1).id));
  const sparse = [mk('a', 1), mk('b', 1), mk('d', 3), mk('e', 3), mk('f', 3)]; // only 2 easy cards
  assert.equal(pickNext(sparse, {}, [], () => 0.99, 1).id, 'f');
});

test('promptOf splits instruction from expression', () => {
  assert.deepEqual(promptOf({ front: 'Derivative: $\\sin x$', set: 'derivatives' }), { ask: 'Derivative', expr: '$\\sin x$' });
  assert.deepEqual(promptOf({ front: 'Value: $\\sin\\frac{\\pi}{6}$', set: 'special values' }), { ask: 'Value', expr: '$\\sin\\frac{\\pi}{6}$' });
  assert.deepEqual(promptOf({ front: 'nitrate', set: 'ions' }), { ask: 'Formula of', expr: 'nitrate' });
  assert.deepEqual(promptOf({ front: 'Rolle: a $b$: c', set: 'x' }), { ask: 'Rolle', expr: 'a $b$: c' });
  assert.deepEqual(promptOf({ front: 'A critical number $c$ has', set: 'theorems' }), { ask: '', expr: 'A critical number $c$ has' });
});

// ---- card text: every $-segment is valid LaTeX, and nothing breaks the Todoist line format ----
import vm from 'node:vm';
// The bundled KaTeX is a browser UMD script (it sets self.katex), so run it the way a page would.
const sandbox = { self: {} };
vm.runInNewContext(readFileSync(new URL('../public/vendor/katex/katex.min.js', import.meta.url), 'utf8'), sandbox);
const katex = sandbox.self.katex;
const segs = text => String(text).split('$').filter((_, i) => i % 2 === 1);

test('every seed card renders in KaTeX with no errors', () => {
  for (const c of seed) {
    for (const t of [c.front, c.answer, ...c.wrong]) {
      assert.equal(String(t).split('$').length % 2, 1, `unbalanced $ in ${c.front}`);
      for (const m of segs(t)) katex.renderToString(m, { throwOnError: true, strict: 'error' });
    }
  }
});

test('seed card text never contains a pipe or a newline', () => {
  for (const c of seed) for (const t of [c.front, c.answer, c.why, ...c.wrong]) assert.ok(!/[|\n]/.test(t), `${c.front}: ${t}`);
});

import { recallSeconds, flashSeconds, thrustFor, FALL, AIRBORNE } from '../public/ascent/core.js';

test('Ignite: sooner pays more, waiting pays least, a new card has one fixed push', () => {
  assert.ok(thrustFor(true, false, 0, 8) > thrustFor(true, false, 4, 8));
  assert.ok(thrustFor(true, false, 8, 8) > thrustFor(false, false, 0, 8) * 2);
  assert.equal(thrustFor(true, true, 0, 8), thrustFor(true, true, 60, 8));
  assert.equal(flashSeconds(10), 3); assert.equal(flashSeconds(500), 5);
  assert.equal(recallSeconds(0), 9); assert.equal(recallSeconds(40), 5);
});

test('Ignite: a wrong answer falls, but never under the last world or back onto the pad', () => {
  const miss = (p, ms, how) => answer({ ...newRun(), p, ms }, false, 1, 0, 6, 1, how).run.p;
  near(miss(.5, 3, { fall: FALL }), .45);
  near(miss(.41, 3, { fall: FALL }), .4);
  near(miss(.06, 0, { fall: FALL }), AIRBORNE);
  near(miss(.02, 0, { fall: FALL }), .02);
  near(miss(.5, 3), .5);
});

test('a card picked from the options without igniting does not move up', () => {
  const NOW = 1.8e12, DAY = 864e5;
  assert.deepEqual(grade({}, 'n', true, NOW, false).n, { b: 1, seen: 1, t: NOW });
  const old = { x: { b: 3, seen: 4, t: NOW - 9 * DAY } }, after = grade(old, 'x', true, NOW, false);
  assert.deepEqual(after.x, { b: 3, seen: 5, t: NOW - 9 * DAY }); assert.ok(isDue(after.x, NOW));
  assert.equal(grade(old, 'x', false, NOW, false).x.b, 1);
});
