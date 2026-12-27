import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { nextScene, waiting, unseal, COUNT } from '../public/story.js';

const D = (day, h = 12) => Date.parse('2027-01-04T00:00:00-06:00') + ((day - 1) * 24 + h) * 3600e3;
const watched = (...days) => ({ at: Object.fromEntries(days.map((d, i) => [i, D(d)])) });

test('nothing before the term starts, then the first scene', () => {
  assert.equal(nextScene({}, D(0)), null);
  assert.equal(nextScene(undefined, D(1)), 0);
});
test('at most one scene a day, by Edmonton days', () => {
  assert.equal(nextScene(watched(1), D(1, 23.9)), null);
  assert.equal(nextScene(watched(1), D(2, 0.1)), 1);
});
test('a missed week does not skip anything', () => assert.equal(nextScene(watched(1, 2), D(12)), 2));
test('the longer scenes keep four days between them', () => {
  const rec = { at: { 0: D(1), 1: D(1), 2: D(1), 3: D(1), 4: D(2) } };
  assert.equal(nextScene(rec, D(4)), null);
  assert.equal(nextScene(rec, D(5)), 5);
});
test('syllabus week is the introduction: the seventh scene waits for week two', () => {
  const rec = { at: { 0: D(1), 1: D(1), 2: D(1), 3: D(1), 4: D(2), 5: D(5) } };
  assert.equal(nextScene(rec, D(7)), null);
  assert.equal(nextScene(rec, D(8)), 6);
});
test('it stops when the scenes run out', () => assert.equal(nextScene(watched(...Array.from({ length: COUNT }, (_, i) => i + 1)), D(40)), null));
test('a scene waits only once a session earned it, and keeps waiting', () => {
  assert.equal(waiting({}, D(1)), null);
  assert.equal(waiting({ ready: D(1, 10) }, D(9)), 0);
  assert.equal(waiting({ ...watched(1), ready: D(1, 10) }, D(2)), null);
  assert.equal(waiting({ ...watched(1), ready: D(2, 10) }, D(3)), 1);
});
test('the sealed player opens again', () => {
  const b = fs.readFileSync(new URL('../public/story/m.bin', import.meta.url)), { zip, body } = unseal(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
  assert.equal(zip, true);
  assert.match(zlib.gunzipSync(Buffer.from(body)).toString().slice(-400), /export\s*\{/);
});
