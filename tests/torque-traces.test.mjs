import test from 'node:test';
import assert from 'node:assert/strict';
import { monthWon, torqueTraces, traceLine, tracesLabel } from '../public/torque-traces.js';
import { TERM } from '../public/courses.js';

const DAY = 86400e3, start = Date.parse(`${TERM.start}T06:00:00Z`), key = (ms) => new Date(ms - 6 * 3600e3).toISOString().slice(0, 10);
const run = (c, at, m = 60) => ({ s: at, m, p: m, c, t: c, f: 1 });
const clips = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((id) => ({ id, title: `Clip ${id}`, unlock: 1 }));
const state = (controls = {}, sessions = []) => ({ controls, clips, data: { week: { days: [] }, sessions: { items: sessions } } });

test('an empty record is an empty workshop', () => {
  const t = torqueTraces(state(), start + DAY, ['2026-11']);
  assert.deepEqual([t.binders, t.old, t.sheets, t.pennants, t.photos, t.hats, t.cup, t.tire, t.rocket], [[], [], 0, 0, [], [], 0, 0, 0]);
  assert.equal(tracesLabel(t), "Torque's workshop");
});
test('a new term starts on an empty shelf, and last term moves under the bench', () => {
  const c = { focusLog: [run('MATH 100', start - 20 * DAY, 120), run('MATH 101', start + DAY, 90)], reviewed: { x: start - 9 * DAY, y: start + DAY, z: 0 }, perfect: { [key(start - 5 * DAY)]: 3, [key(start + 2 * DAY)]: 3 } };
  const before = torqueTraces(state(c), start - DAY), after = torqueTraces(state(c), start + 5 * DAY);
  assert.deepEqual(before.binders.map((b) => b.code), ['MATH 100']); assert.deepEqual([before.old, before.sheets, before.pennants, before.tire], [[], 1, 1, 2]);
  assert.deepEqual([after.binders.map((b) => [b.code, b.h]), after.old.map((b) => b.code)], [[['MATH 101', 1.5]], ['MATH 100']]);
  assert.deepEqual([after.sheets, after.pennants, after.tire], [1, 1, 2]);
});
test('sessions with Claude count, mistakes and slips of a few minutes do not', () => {
  const t = torqueTraces(state({}, [{ course: 'CHEM 105', at: start + DAY, min: 45 }, { course: 'MATH 102', at: start + DAY, min: 50, mistake: true }, { course: 'ENGL 199', at: start + DAY, min: 5 }]), start + 2 * DAY);
  assert.deepEqual(t.binders.map((b) => b.code), ['CHEM 105']);
});
test('photos are the clips he won, newest first, six at most, each once', () => {
  const log = [...clips.map((x, i) => ({ k: 'clip', id: x.id, at: start + i })), { k: 'clip', id: 'h', at: start }, { k: 'fact', at: start }, { k: 'clip', id: 'gone', at: start + 99 }];
  assert.deepEqual(torqueTraces(state({ dropLog: log }), start + DAY).photos.map((p) => p.id), ['h', 'g', 'f', 'e', 'd', 'c']);
});
test('a hat hangs as soon as it is won, and study from later months cannot win it', () => {
  const many = (from) => Array.from({ length: 28 }, (_, i) => run('MATH 100', from + i * DAY, 170)), dec = Date.parse('2026-12-02T18:00:00Z'), jan = Date.parse('2027-01-02T18:00:00Z');
  assert.equal(monthWon(state({ focusLog: many(dec) }), '2026-12'), true);
  assert.equal(monthWon(state({ focusLog: many(jan) }), '2026-12'), false);
  assert.equal(monthWon(state({ focusLog: many(dec), buildReset: jan }), '2026-12'), false);
  assert.equal(monthWon(state({ tq: { won: { '2026-11': true } } }), '2026-11'), true);
  assert.deepEqual(torqueTraces(state({ focusLog: many(dec) }), dec + 27 * DAY, ['2026-12']).hats, ['2026-12']);
  assert.deepEqual(torqueTraces(state({ focusLog: many(dec) }), jan, ['2026-12']).hats, ['2026-12']);
});
test('every thing has one short line, which never folds', () => {
  const t = { term: TERM.name, sheets: 1, pennants: 2, cup: 9, tire: 135, rocket: 4200 }, x = { code: 'MATH 101', h: 4, title: 'Aurora', name: 'Toque', month: 'December' };
  for (const k of ['binder', 'old', 'sheets', 'pennants', 'photo', 'hat', 'cup', 'tire', 'rocket', 'box', 'laptop', 'window']) { const line = traceLine(k, t, x); assert.ok(line && line.length < 64 && !/[.!?]\s/.test(line), `${k}: ${line}`); assert.ok(!line.includes('undefined')); }
  assert.match(traceLine('sheets', t), /^1 topic reviewed/);
});
test('the hat he has on is named, so its hook stays empty, and only the last three hang', () => {
  const won = Object.fromEntries(['2026-11', '2026-12', '2027-01', '2027-02'].map((m) => [m, true])), opened = { '2027-01': start, '2027-02': start }, t = torqueTraces(state({ tq: { won, opened } }), Date.parse('2027-03-10T18:00:00Z'), Object.keys(won), '2027-01');
  assert.deepEqual([t.hats, t.worn], [['2026-12', '2027-01', '2027-02'], '2027-01']);
});
