import test from 'node:test';
import assert from 'node:assert/strict';
import { rubber, landing, spring } from '../public/pager.js';

test('past the ends the drag resists and never reaches a full page', () => {
  assert.equal(rubber(0, 400), 0);
  assert.ok(rubber(100, 400) > 0 && rubber(100, 400) < 50);
  assert.equal(rubber(-100, 400), -rubber(100, 400));
  assert.ok(rubber(1e5, 400) < 400);
});
test('a slow drag turns the page only past halfway', () => {
  assert.equal(landing(-150, 0, 400, true, true), 0);
  assert.equal(landing(-210, 0, 400, true, true), 1);
  assert.equal(landing(210, 0, 400, true, true), -1);
});
test('a flick turns the page from a short drag, and a flick back cancels it', () => {
  assert.equal(landing(-60, -0.6, 400, true, true), 1);
  assert.equal(landing(-60, -0.35, 400, true, true), 1);
  assert.equal(landing(-10, -0.6, 400, true, true), 0);   // a twitch is not a flick
  assert.equal(landing(-260, 0.6, 400, true, true), 0);
  assert.equal(landing(-60, 3, 400, true, true), 0);   // never jumps to the page on the other side
});
test('no page beyond the first and last', () => {
  assert.equal(landing(-300, -2, 400, true, false), 0);
  assert.equal(landing(300, 2, 400, false, true), 0);
});
test('the spring starts at the finger with its speed and settles without bouncing', () => {
  const [x, v] = spring(-100, -0.5, -400, 0);
  assert.equal(x, -100); assert.ok(Math.abs(v + 0.5) < 1e-9);
  let last = 0;
  for (let t = 0; t <= 800; t += 16) { const [p] = spring(0, 0, -400, t); assert.ok(p <= last && p >= -400); last = p; }
  assert.ok(Math.abs(last + 400) < 0.5);
});
