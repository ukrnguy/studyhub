import test from 'node:test';
import assert from 'node:assert/strict';
import { inParcel, parcelDue, torqueHat } from '../public/render.js';
import { torqueTraces } from '../public/torque-traces.js';
import { CUE, handAt, reach } from '../public/torque-parcel.js';
import { Vector3 } from '../public/vendor/three.module.min.js';

const NOW = Date.parse('2027-02-20T18:00:00Z'), MIN = 60e3;
const st = (opened, won = { '2026-12': true, '2027-01': true, '2027-02': true }) => ({ controls: { tq: { won, opened } }, clips: [], drill: {}, data: { week: { days: [{ key: '2027-02-20', items: [] }] }, alerts: { items: [] }, sessions: { items: [] } } });
const ALL = ['2026-12', '2027-01', '2027-02'], calm = { mood: 'steady' };

test('a hat from 2027 comes once, in a parcel; older ones were never sent', () => {
  assert.equal(inParcel(st(), '2026-12'), false);
  assert.equal(inParcel(st(), '2027-02'), true);
  assert.equal(inParcel(st({ '2027-02': NOW }), '2027-02'), false);
  assert.equal(parcelDue(st(), NOW, ['2026-12']), '');
  assert.equal(parcelDue(st({ '2027-01': 1, '2027-02': 1 }), NOW, ALL), '');
});
test('two hats waiting come oldest first, and not one right after the other', () => {
  assert.equal(parcelDue(st(), NOW, ALL), '2027-01');
  const s = st({ '2027-01': NOW });
  assert.equal(parcelDue(s, NOW + 5 * MIN, ALL), '');
  assert.equal(parcelDue(s, NOW + 50 * MIN, ALL), '2027-02');
});
test('a hat still in its parcel does not hang on the pegboard', () => {
  assert.deepEqual(torqueTraces(st(), NOW, ALL).hats, ['2026-12']);
  assert.deepEqual(torqueTraces(st({ '2027-01': 1 }), NOW, ALL).hats, ['2026-12', '2027-01']);
});
test('he keeps a new hat on for a while after unpacking it, but not in his sleep', () => {
  const s = st({ '2027-02': NOW });
  for (let m = 0; m < 45; m += 5) assert.equal(torqueHat(s, NOW + m * MIN, ALL, { mood: 'low' }), '2027-02');
  assert.equal(torqueHat(s, NOW + 5 * MIN, ALL, { ...calm, night: true }), '');
  assert.equal(torqueHat(s, NOW + 50 * MIN, ALL, { mood: 'low' }), '');
});
test('his arms reach what they can and stay in their joints otherwise', () => {
  const rest = [0.12, 0.1, -1.5, 0.75];
  for (const s of [-1, 1]) {
    for (const p of [[0.12, 0.02, 0.14], [0.16, 0.2, 0.12], [0.2, 0.1, 0.1]]) { const to = new Vector3(s * p[0], p[1], p[2]); assert.ok(handAt(s, reach(s, to, reach(s, to, rest))).distanceTo(to) < 0.01, `${s} ${p}`); }
    for (const v of reach(s, new Vector3(s * 3, 3, 3), rest)) assert.ok(Number.isFinite(v) && Math.abs(v) < 3);
  }
});
test('the scene runs in order and stays under 15 seconds', () => {
  const at = ['hover', 'release', 'thud', 'leave', 'lean', 'cut', 'slit', 'open', 'reach', 'lift', 'show', 'raise', 'on', 'push', 'end'].map((k) => CUE[k]);
  assert.deepEqual(at, [...at].sort((a, b) => a - b)); assert.ok(CUE.end < 15);
});
