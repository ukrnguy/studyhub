import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickLocked, finalsEarnings, earnings, collection, rollDrop, FINALS_START, CLIP_TIERS } from '../public/rewards.js';

const T0 = FINALS_START + 3 * 3600e3; // Dec 13, 03:00 Edmonton
const clips = [
  { id: 'base1', fact: 'f', tier: 'reel' },
  { id: 'r1', unlock: 1, tier: 'reel' }, { id: 'r2', unlock: 1, tier: 'reel' },
  { id: 's1', unlock: 1, tier: 'scene' }, { id: 'f1', unlock: 1, tier: 'feature' }, { id: 'l1', unlock: 1, tier: 'legend' },
];
const locked = clips.filter((c) => c.unlock);
const seq = (...xs) => { let i = 0; return () => xs[i++ % xs.length]; };

test('clip tiers follow the odds', () => {
  const n = { reel: 0, scene: 0, feature: 0, legend: 0 };
  for (let i = 0; i < 20000; i++) n[pickLocked(locked, [], Math.random).tier] += 1;
  assert.ok(Math.abs(n.reel / 20000 - 0.6) < 0.03 && Math.abs(n.legend / 20000 - 0.02) < 0.01, JSON.stringify(n));
  assert.equal(Object.values(CLIP_TIERS).reduce((a, t) => a + t.w, 0).toFixed(2), '1.00');
});
test('ten dry clip drops make the next one Feature or better', () => {
  const log = Array.from({ length: 9 }, (_, i) => ({ k: 'clip', id: `x${i}`, t: i % 2 ? 'scene' : 'reel' }));
  for (let i = 0; i < 50; i++) assert.ok(['feature', 'legend'].includes(pickLocked(locked, log, Math.random).tier));
  assert.equal(pickLocked(locked, log.slice(1), seq(0.999, 0)).tier, 'reel');  // nine in a row is not yet the floor
});
test('a prize drop gives the best tier left', () => {
  assert.equal(pickLocked(locked, [], Math.random, 'legend').id, 'l1');
  assert.equal(pickLocked(locked.filter((c) => c.tier !== 'legend'), [], Math.random, 'legend').id, 'f1');
});

const fmLog = (mins, s0 = T0) => mins.map((m, i) => ({ s: s0 + i * 6 * 60e3, m, p: 0, c: 'X', t: 'Finals Mode', f: 0 }));
test('Finals time adds up per day: one drop per full hour', () => {
  const ev = finalsEarnings({ controls: { focusLog: fmLog(Array(25).fill(5)) }, data: {} });
  assert.equal(ev.length, 2);                       // 125 min
  assert.deepEqual(ev.map((e) => e.key), ['fh2026-12-13-1', 'fh2026-12-13-2']);
  assert.equal(finalsEarnings({ controls: { focusLog: fmLog(Array(25).fill(5), FINALS_START - 86400e3) }, data: {} }).length, 0);  // before the start
  assert.equal(finalsEarnings({ controls: { focusLog: fmLog(Array(25).fill(5)).map((e) => ({ ...e, bf: 1 })) }, data: {} }).length, 0); // estimates
});
test('mock secured, timed run and exam are drops outside the cap', () => {
  const pack = { id: 'p1', course: 'ENGG 130', questions: [{ id: 'a', marks: 2 }, { id: 'b', marks: 3 }] };
  const state = { now: Date.UTC(2026, 11, 20), data: { finals: { packs: [pack], exams: [{ code: 'ENGG 130', date: '2026-12-15', start: '09:00', hours: 3 }] } },
    controls: { fm: { q: { p1: { a: { s: 2, at: T0 }, b: { s: 3, at: T0 + 60e3 } } }, runs: [{ p: 'p1', at: T0 + 1e6, score: 80 }] },
      focusLog: [1, 2, 3, 4].map((i) => ({ s: T0 + i * 3600e3, m: 50, p: 50, f: 1, t: 'Block' })) } };
  const ev = earnings(state);
  assert.equal(ev.filter((e) => e.bonus).length, 3);
  assert.equal(ev.filter((e) => !e.bonus).length, 3);  // four blocks, cap of three
  assert.deepEqual(ev.filter((e) => e.prize).map((e) => e.key).sort(), ['fmp1', 'fxENGG 130']);
});
test('old drops use up the earliest events; new ones name theirs', () => {
  const focusLog = [1, 2].map((i) => ({ s: T0 + i * 3600e3, m: 50, p: 50, f: 1, t: 'Block' }));
  const st = (dropLog) => ({ now: T0 + 86400e3, data: {}, controls: { focusLog, dropLog } });
  assert.equal(collection(st([]), clips).pending, 2);
  assert.equal(collection(st([{ k: 'fact', id: 'base1' }]), clips).pending, 1);
  const s2 = st([{ k: 'fact', id: 'base1' }]), r = rollDrop(s2, clips, 0, () => 0.9);
  assert.equal(r.got[0].ev, `f${focusLog[1].s}`);
  assert.equal(collection(st([{ k: 'fact', id: 'base1' }, ...r.got]), clips).pending, 0);
});
test('a prize drop opens as a top-tier clip', () => {
  const pack = { id: 'p1', questions: [{ id: 'a', marks: 1 }] };
  const s = { now: T0 + 1e7, data: { finals: { packs: [pack] } }, controls: { fm: { q: { p1: { a: { s: 1, at: T0 } } } } } };
  const r = rollDrop(s, clips, 0, () => 0.99);
  assert.equal(r.got[0].id, 'l1'); assert.equal(r.got[0].t, 'legend'); assert.equal(r.got[0].ev, 'fmp1');
});
