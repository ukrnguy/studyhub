import test from 'node:test';
import assert from 'node:assert/strict';
import { creditMs, phase, idleGuard, LIMITS } from '../public/idle.js';

const MIN = 60e3;

test('credit stops at last input + allowance, and hidden time earns nothing', () => {
  assert.equal(creditMs(0, 10 * MIN, { lastInput: 0, allow: 5 * MIN }), 5 * MIN);
  assert.equal(creditMs(6 * MIN, 10 * MIN, { lastInput: 0, allow: 5 * MIN }), 0);
  assert.equal(creditMs(0, 2 * MIN, { lastInput: 1 * MIN, allow: 5 * MIN }), 2 * MIN);
  assert.equal(creditMs(0, 2 * MIN, { lastInput: 1 * MIN, allow: 5 * MIN, hidden: true }), 0);
});

test('phase: counting, then asking, then stopped after the answer window', () => {
  assert.equal(phase(19 * MIN, 0, LIMITS.paper).state, 'on');
  assert.equal(phase(21 * MIN, 0, LIMITS.paper).state, 'ask');
  assert.equal(phase(24 * MIN, 0, LIMITS.paper).state, 'off');
  assert.equal(phase(24 * MIN, 0, LIMITS.paper).askedAt, 20 * MIN);
});

function fakeDoc() {
  const ls = {};
  return { hidden: false, addEventListener: (e, f) => { (ls[e] ||= []).push(f); }, removeEventListener: (e, f) => { ls[e] = (ls[e] || []).filter((x) => x !== f); }, fire: (e) => (ls[e] || []).forEach((f) => f()) };
}

test('guard asks, stops with no answer, and forgives an answered gap', () => {
  let t = 0; const doc = fakeDoc(), log = [];
  const g = idleGuard({ allow: () => 5 * MIN, now: () => t, doc, onAsk: (a) => log.push(['ask', a]), onStop: (a) => log.push(['stop', a]), onBack: (gap) => log.push(['back', gap]) });
  t = 4 * MIN; assert.equal(g.check(), 'on');
  t = 6 * MIN; assert.equal(g.check(), 'ask');
  t = 7 * MIN; doc.fire('pointerdown');                     // answered within the window: the 2 min after asking count
  assert.deepEqual(log, [['ask', 5 * MIN], ['back', 2 * MIN]]);
  assert.equal(g.state, 'on');
  t = 13 * MIN; g.check(); assert.equal(g.state, 'ask');
  t = 40 * MIN; g.check(); assert.equal(g.state, 'off');      // the forgotten-tab case: stops at 12 min
  assert.deepEqual(log.slice(2), [['ask', 12 * MIN], ['stop', 12 * MIN]]);
  t = 41 * MIN; doc.fire('keydown'); assert.deepEqual(log.at(-1), ['back', 0]);
  g.stop(); t = 99 * MIN; doc.fire('keydown'); assert.equal(g.last, 41 * MIN);
});

test('a hidden page never triggers the question; coming back counts as activity', () => {
  let t = 0; const doc = fakeDoc(); let asked = 0;
  const g = idleGuard({ allow: () => 5 * MIN, now: () => t, doc, onAsk: () => asked++ });
  doc.hidden = true; t = 60 * MIN; g.check(); assert.equal(asked, 0);
  doc.hidden = false; doc.fire('visibilitychange'); assert.equal(g.last, 60 * MIN);
});

test("tonight's case: Finals Mode left open on a question earns 20 min at most, not 90", () => {
  let credited = 0, from = 0;
  for (let now = 60e3; now <= 180 * MIN; now += 60e3) { credited += creditMs(from, now, { lastInput: 0, allow: LIMITS.paper }); from = now; }
  assert.equal(credited, 20 * MIN);
});
