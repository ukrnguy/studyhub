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
test('wear follows the hours of this term, and is full at 150 h', () => {
  const items = [{ at: start - 48 * H, min: 120 }, { at: start + 24 * H, min: 90 }, { at: start + 48 * H, min: 90, mistake: true }];
  const st = { data: { sessions: { items } }, controls: {} };
  assert.equal(torqueWear(st, start + 72 * H), 1.5 / 150);        // only this term's, mistakes left out
  assert.equal(torqueWear(st, start - 24 * H), 3.5 / 150);        // between terms he keeps his marks
  assert.equal(torqueWear({ data: { sessions: { items: Array(200).fill(items[1]) } }, controls: {} }, start + 72 * H), 1);
});
test('every Torque file is in the offline shell', () => {
  const sw = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
  for (const f of ['torque', 'torque-body', 'torque-close', 'roam']) assert.ok(sw.includes(`'/${f}.js'`), f);
});
