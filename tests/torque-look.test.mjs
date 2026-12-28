import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lenses, readMs } from '../public/torque-close.js';
import { torqueWear } from '../public/render.js';
import { TERM } from '../public/courses.js';

const start = Date.parse(`${TERM.start}T06:00:00Z`), H = 3600e3;
const src = readFileSync(new URL('../public/torque.js', import.meta.url), 'utf8');

test('the warning puts his time next to where the time went, or next to the days left', () => {
  const s = { code: 'CHEM 105', span: '40 min', color: '#111', left: 1, other: { span: '5 h', name: 'MATH 101', color: '#222' } };
  assert.deepEqual(lenses(s), [['40 min', 'CHEM 105', '#111'], ['5 h', 'MATH 101', '#222']]);
  assert.deepEqual(lenses({ ...s, other: null })[1].slice(0, 2), ['1', 'day left']);
});
test('a line stays long enough to read, and never drags', () => {
  assert.equal(readMs('Hi.'), 1100); assert.equal(readMs('word '.repeat(60)), 4200);
});
test('sentences keep numbers and times whole', () => {
  const split = new Function('t', `return ${src.match(/export const sentences = \(t\) => (.*);/)[1]}`);
  assert.deepEqual(split('When 1,561 students tried. Class from 9:00 to 16:50. Nobody apologized.'), ['When 1,561 students tried.', 'Class from 9:00 to 16:50.', 'Nobody apologized.']);
});
test('wear is paced over the whole term, and study can only shape it', () => {
  const D = 24 * H, end = Date.parse(`${TERM.end}T06:00:00Z`) + D, len = end - start;
  const st = (perDay, until) => ({ data: { sessions: { items: Array.from({ length: Math.ceil((until - start) / D) }, (_, i) => Array(Math.ceil(perDay * 60 / 120)).fill({ at: start + i * D + 12 * H, min: Math.min(120, perDay * 60) })).flat() } }, controls: {} });
  const at = (perDay, share) => { const now = start + len * share; return torqueWear(st(perDay, now), now); };
  assert.equal(torqueWear(st(5, end), start - D), 0);                                  // new before the first class
  assert.ok(at(6, 0.1) < 0.16, 'a heavy start does not wear him out');
  assert.ok(Math.abs(at(3, 0.5) - 0.5) < 0.05); assert.ok(at(3, 0.999) > 0.97);        // half at midterm, all of it by the last exam
  assert.ok(at(0.5, 0.5) < at(3, 0.5)); assert.ok(at(8, 0.5) < 0.55);
  assert.equal(torqueWear({ data: {}, controls: {} }, end), 0.5);
  let last = 0; for (let k = 0; k <= 1; k += 0.02) { const v = at(2, k); assert.ok(v >= last - 1e-9); last = v; }
});
test('every Torque file is in the offline shell', () => {
  const sw = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
  for (const f of ['torque', 'torque-body', 'torque-close', 'torque-room', 'torque-traces', 'roam']) assert.ok(sw.includes(`'/${f}.js'`), f);
});
